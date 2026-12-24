import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AcademicsErrors, AttendanceSource, AttendanceStatus, SessionStatus } from '@darnozom/shared-types';
import { AcademicsActor } from '../common/actor';
import { attendanceRights, InstructorBlockedReason, StudentsBlockedReason } from '../domain/attendance-rights';
import { instructorLogEntry, studentLogEntries } from '../domain/attendance-log';
import { Session } from './entities/session.entity';
import { SessionStateService } from './session-state.service';
import { SessionLean, SessionView } from './session.types';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

export interface AttendanceEntryInput {
  studentId: string;
  status: AttendanceStatus;
  note?: string;
}

/** Maps a rights refusal to the error the caller sees. */
function refusal(reason: StudentsBlockedReason | InstructorBlockedReason | undefined): Error {
  switch (reason) {
    case 'CANCELLED': {
      return new ConflictException(AcademicsErrors.ATTENDANCE_CLOSED);
    }
    case 'NOT_OPEN_YET': {
      return new ConflictException(AcademicsErrors.ATTENDANCE_NOT_OPEN);
    }
    case 'INSTRUCTOR_NOT_ATTENDED': {
      return new ConflictException(AcademicsErrors.INSTRUCTOR_NOT_ATTENDED);
    }
    case 'SELF': {
      return new ForbiddenException(AcademicsErrors.ATTENDANCE_SELF_EDIT);
    }
    default: {
      return new ForbiddenException(AcademicsErrors.ATTENDANCE_NOT_ALLOWED);
    }
  }
}

/** Who may edit what is decided by `attendanceRights`; this service only applies it and records the change history. */
@Injectable()
export class SessionAttendanceService {
  constructor(
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    private readonly state: SessionStateService
  ) {}

  private async rightsFor(actor: AcademicsActor, session: SessionLean, now: Date) {
    const supervisorId = await this.state.supervisorIdOf(session.groupId);
    return attendanceRights({ actor, session, group: { supervisorId }, now });
  }

  /** Student attendance: admins, the group's supervisor, or the session's instructor once they are themselves attended. No end limit. */
  async markStudents(actor: AcademicsActor, id: string, entries: AttendanceEntryInput[], now: Date = new Date()): Promise<SessionView> {
    const session = await this.state.loadInOrg(actor, id);
    const rights = await this.rightsFor(actor, session, now);
    if (!rights.canEditStudents) throw refusal(rights.studentsBlockedReason);

    const active = await this.state.activeStudentIds(session.groupId);
    const ids = entries.map((entry) => entry.studentId);
    if (new Set(ids).size !== ids.length || ids.some((studentId) => !active.includes(studentId))) {
      throw new BadRequestException(AcademicsErrors.ATTENDANCE_STUDENT_INVALID);
    }

    const by = oid(actor._id);
    const incoming = entries.map((entry) => ({
      studentId: oid(entry.studentId),
      status: entry.status,
      ...(entry.note?.trim() ? { note: entry.note.trim() } : {}),
      markedBy: by,
      markedAt: now,
      source: AttendanceSource.MANUAL,
    }));
    const kept = session.attendance.filter((row) => !ids.includes(String(row.studentId)));
    const log = studentLogEntries({ previous: session.attendance, incoming, by, at: now, source: AttendanceSource.MANUAL });

    const result = await this.sessionModel
      .updateOne(
        { _id: session._id, status: { $ne: SessionStatus.CANCELLED } },
        { $set: { attendance: [...kept, ...incoming] }, ...(log.length > 0 ? { $push: { attendanceLog: { $each: log } } } : {}) }
      )
      .exec();
    if (result.matchedCount === 0) throw new ConflictException(AcademicsErrors.ATTENDANCE_CLOSED);
    return this.state.reload(session._id, now);
  }

  /** Instructor attendance: admins and the group's supervisor only, never the instructor themselves. */
  async markTeacher(actor: AcademicsActor, id: string, status: AttendanceStatus, now: Date = new Date()): Promise<SessionView> {
    const session = await this.state.loadInOrg(actor, id);
    const rights = await this.rightsFor(actor, session, now);
    if (!rights.canEditInstructor) throw refusal(rights.instructorBlockedReason);

    const by = oid(actor._id);
    const entry = instructorLogEntry({
      userId: session.teacherId,
      previous: session.teacherAttendance,
      next: status,
      by,
      at: now,
      source: AttendanceSource.MANUAL,
    });
    const result = await this.sessionModel
      .updateOne(
        { _id: session._id, status: { $ne: SessionStatus.CANCELLED } },
        { $set: { teacherAttendance: status }, ...(entry ? { $push: { attendanceLog: entry } } : {}) }
      )
      .exec();
    if (result.matchedCount === 0) throw new ConflictException(AcademicsErrors.ATTENDANCE_CLOSED);
    return this.state.reload(session._id, now);
  }
}
