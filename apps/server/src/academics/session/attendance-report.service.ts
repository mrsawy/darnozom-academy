import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { AcademicsErrors, ATTENDANCE_ADMIN_ROLES, AttendanceStatus, GroupStudentStatus, hasAnyRole, SessionStatus } from '@darnozom/shared-types';
import { User } from 'src/user/entities/user.entity';
import { withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import {
  AttendanceReport,
  buildInstructorReport,
  buildStudentReport,
  ReportSession,
} from '../domain/attendance-report';
import { resolveSessionScope } from '../domain/session-scope';
import { Group } from '../group/entities/group.entity';
import { AttendanceReportPayload } from './dto/attendance-report.dto';
import { Session } from './entities/session.entity';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
/** Sessions read for one report. A bigger range is cut off and flagged, never silently wrong. */
export const REPORT_SESSION_CAP = 20_000;

export interface AttendanceReportView extends AttendanceReport {
  groupBy: AttendanceReportPayload['groupBy'];
  /** True when the range held more sessions than one report reads; narrow the dates. */
  truncated: boolean;
}

interface ReportSessionLean {
  _id: Types.ObjectId;
  groupId: Types.ObjectId;
  teacherId: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  status: SessionStatus;
  teacherAttendance?: AttendanceStatus | null;
  attendance?: { studentId: Types.ObjectId; status: AttendanceStatus }[];
}

/**
 * Attendance per student or per instructor over a date range.
 * Admins see the whole organization, a supervisor their groups, an instructor their own sessions (students only).
 */
@Injectable()
export class AttendanceReportService {
  constructor(
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(User.name) private readonly userModel: Model<User>
  ) {}

  private async scopeFilter(actor: AcademicsActor, groupBy: AttendanceReportPayload['groupBy']): Promise<FilterQuery<Session>> {
    const scope = resolveSessionScope(actor);
    const organizationId = oid(actor.organizationId);
    switch (scope.kind) {
      case 'ORG': {
        if (!hasAnyRole(actor, ATTENDANCE_ADMIN_ROLES)) throw new ForbiddenException(AcademicsErrors.ATTENDANCE_NOT_ALLOWED);
        return { organizationId };
      }
      case 'SUPERVISOR': {
        const supervised = await this.groupModel
          .find(withNotDeletedFilter({ organizationId, supervisorId: oid(scope.supervisorId) }))
          .select('_id')
          .lean<{ _id: Types.ObjectId }[]>()
          .exec();
        const alternatives: FilterQuery<Session>[] = [{ groupId: { $in: supervised.map((group) => group._id) } }];
        if (scope.teacherId) alternatives.push({ teacherId: oid(scope.teacherId) });
        return { organizationId, $or: alternatives };
      }
      case 'TEACHER': {
        // An instructor does not get a league table of colleagues; their own sessions, student by student, only.
        if (groupBy === 'instructor') throw new ForbiddenException(AcademicsErrors.ATTENDANCE_NOT_ALLOWED);
        return { organizationId, teacherId: oid(scope.teacherId) };
      }
      default: {
        throw new ForbiddenException(AcademicsErrors.ATTENDANCE_NOT_ALLOWED);
      }
    }
  }

  async report(actor: AcademicsActor, payload: AttendanceReportPayload, now: Date = new Date()): Promise<AttendanceReportView> {
    const scope = await this.scopeFilter(actor, payload.groupBy);
    const requested: FilterQuery<Session> = {};
    if (payload.groupId) requested.groupId = oid(payload.groupId);
    if (payload.teacherId) requested.teacherId = oid(payload.teacherId);
    if (payload.from || payload.to) {
      requested.startsAt = { ...(payload.from ? { $gte: new Date(payload.from) } : {}), ...(payload.to ? { $lt: new Date(payload.to) } : {}) };
    }

    const found = await this.sessionModel
      // The scope goes last so it always overrides the requested filters.
      .find({ $and: [requested, scope] })
      .select('_id groupId teacherId startsAt endsAt status teacherAttendance attendance.studentId attendance.status')
      .limit(REPORT_SESSION_CAP + 1)
      .lean<ReportSessionLean[]>()
      .exec();
    const truncated = found.length > REPORT_SESSION_CAP;
    const sessions: ReportSession[] = found.slice(0, REPORT_SESSION_CAP).map((session) => ({
      _id: String(session._id),
      groupId: String(session.groupId),
      teacherId: String(session.teacherId),
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      status: session.status,
      teacherAttendance: session.teacherAttendance ?? null,
      attendance: (session.attendance ?? []).map((row) => ({ studentId: String(row.studentId), status: row.status })),
    }));

    if (payload.groupBy === 'instructor') {
      const names = await this.namesOf([...new Set(sessions.map((session) => session.teacherId))]);
      return { groupBy: 'instructor', truncated, ...buildInstructorReport(sessions, names, now) };
    }

    const groupIds = [...new Set(sessions.map((session) => session.groupId))];
    const groups =
      groupIds.length > 0
        ? await this.groupModel
            .find({ _id: { $in: groupIds.map((id) => oid(id)) } })
            .select('students')
            .lean<{ _id: Types.ObjectId; students?: { studentId: Types.ObjectId; status?: GroupStudentStatus }[] }[]>()
            .exec()
        : [];
    const roster = new Map(
      groups.map((group) => [
        String(group._id),
        (group.students ?? []).filter((student) => student.status !== GroupStudentStatus.WITHDRAWN).map((student) => String(student.studentId)),
      ])
    );
    const report = buildStudentReport(sessions, roster, new Map(), now);
    const names = await this.namesOf(report.rows.map((row) => row.id));
    const rows = report.rows.map((row) => ({ ...row, name: names.get(row.id) ?? row.id })).sort((a, b) => a.name.localeCompare(b.name));
    return { groupBy: 'student', truncated, rows, totals: report.totals };
  }

  private async namesOf(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const users = await this.userModel
      .find({ _id: { $in: ids.map((id) => oid(id)) } })
      .select('_id firstName lastName')
      .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string }[]>()
      .exec();
    return new Map(users.map((user) => [String(user._id), `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()]));
  }
}
