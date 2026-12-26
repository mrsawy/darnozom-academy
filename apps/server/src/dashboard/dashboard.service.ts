import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import {
  IAdminDashboardCounts,
  IAttentionItem,
  AttentionKey,
  ITeacherDashboardData,
  IParentDashboardData,
  IParentChildCard,
  ITeacherSession,
  IGroupCard,
  ILatestEvaluation,
  IActionItem,
  IBalanceEntry,
  IAdminOverview,
  GroupStudentStatus,
  GroupStatus,
  SessionStatus,
  TaskStatus,
  FamilyPaymentState,
  ShariaStatus,
  PayStatementStatus,
  CertificateStatus,
  CertificateType,
  LedgerEntryType,
} from '@darnozom/shared-types';
import { Group } from '../academics/group/entities/group.entity';
import { Session } from '../academics/session/entities/session.entity';
import { Task } from '../academics/task/entities/task.entity';
import { ContentVersion } from '../course/entities/content-version.entity';
import { CourseContent } from '../course/entities/course-content.entity';
import { FamilyPayment } from '../billing/entities/payment.entity';
import { LedgerEntry } from '../billing/entities/ledger-entry.entity';
import { PayStatement } from '../payroll/entities/pay-statement.entity';
import { Certificate } from '../certificate/entities/certificate.entity';
import { User } from '../user/entities/user.entity';
import { Program } from '../academics/program/entities/program.entity';
import { avg, rate, tallySessions, topAndBottom, OverviewSession } from './admin-overview.calc';
import { GROUP_LABEL_FIELDS, GROUP_LABEL_POPULATE, groupLabel, type GroupLabelSource } from 'src/academics/group/group-label';

const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : null);

@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(Task.name) private readonly taskModel: Model<Task>,
    @InjectModel(CourseContent.name) private readonly courseContentModel: Model<CourseContent>,
    @InjectModel(ContentVersion.name) private readonly contentVersionModel: Model<ContentVersion>,
    @InjectModel(FamilyPayment.name) private readonly familyPaymentModel: Model<FamilyPayment>,
    @InjectModel(LedgerEntry.name) private readonly ledgerEntryModel: Model<LedgerEntry>,
    @InjectModel(PayStatement.name) private readonly payStatementModel: Model<PayStatement>,
    @InjectModel(Certificate.name) private readonly certificateModel: Model<Certificate>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Program.name) private readonly programModel: Model<Program>
  ) {}

  /** Programme / group / teacher / student picture for the academy home page. */
  async getAdminOverview(orgId: string): Promise<IAdminOverview> {
    const oid = new Types.ObjectId(orgId);
    const [programs, groups, sessionDocs, issuedCertificates] = await Promise.all([
      this.programModel.find({ organizationId: oid, deletedAt: null }, { name: 1 }).lean(),
      this.groupModel
        .find({ organizationId: oid, deletedAt: null, status: { $ne: GroupStatus.CANCELLED } })
        .select('programId teacherId status students.studentId students.status')
        .lean(),
      this.sessionModel
        .find({
          organizationId: oid,
          deletedAt: null,
          status: { $in: [SessionStatus.COMPLETED, SessionStatus.REPORT_PENDING] },
        })
        .select('groupId teacherId attendance.studentId attendance.status report.evaluations')
        .lean(),
      this.certificateModel.find({ organizationId: oid, status: CertificateStatus.ISSUED }).select('programId type').lean(),
    ]);

    const certificatesByProgram = new Map<string, number>();
    const certificatesByType = Object.fromEntries(Object.values(CertificateType).map((type) => [type, 0])) as Record<CertificateType, number>;
    for (const certificate of issuedCertificates) {
      const pid = String(certificate.programId);
      certificatesByProgram.set(pid, (certificatesByProgram.get(pid) ?? 0) + 1);
      if (certificate.type in certificatesByType) certificatesByType[certificate.type] += 1;
    }

    const sessions: OverviewSession[] = sessionDocs.map((s) => ({
      groupId: String(s.groupId),
      teacherId: String(s.teacherId),
      attendance: (s.attendance ?? []).map((a) => ({ studentId: String(a.studentId), status: a.status })),
      evaluations: (s.report?.evaluations ?? []).map((e) => ({
        studentId: String(e.studentId),
        participation: e.participation,
        understanding: e.understanding,
        behavior: e.behavior,
        homework: e.homework,
      })),
    }));
    const { byTeacher, byStudent, byGroup } = tallySessions(sessions);

    const activeStudentIds = new Set<string>();
    const teacherGroups = new Map<string, number>();
    const teacherStudents = new Map<string, Set<string>>();
    const perProgram = new Map<string, { groups: number; running: number; students: Set<string>; groupIds: string[] }>();
    let runningGroups = 0;

    for (const g of groups) {
      const active = (g.students ?? []).filter((st) => st.status === GroupStudentStatus.ACTIVE).map((st) => String(st.studentId));
      const isRunning = g.status === GroupStatus.RUNNING;
      if (isRunning) runningGroups += 1;
      active.forEach((id) => activeStudentIds.add(id));
      if (g.teacherId) {
        const tid = String(g.teacherId);
        teacherGroups.set(tid, (teacherGroups.get(tid) ?? 0) + 1);
        const set = teacherStudents.get(tid) ?? new Set<string>();
        active.forEach((id) => set.add(id));
        teacherStudents.set(tid, set);
      }
      const pid = g.programId ? String(g.programId) : undefined;
      if (pid) {
        const p = perProgram.get(pid) ?? { groups: 0, running: 0, students: new Set<string>(), groupIds: [] };
        p.groups += 1;
        if (isRunning) p.running += 1;
        active.forEach((id) => p.students.add(id));
        p.groupIds.push(String(g._id));
        perProgram.set(pid, p);
      }
    }

    const teacherIds = [...teacherGroups.keys()];
    const studentRows = [...byStudent.entries()].filter(([, t]) => t.scoreCount > 0);
    const nameIds = [...new Set([...teacherIds, ...studentRows.map(([id]) => id)])];
    const users =
      nameIds.length > 0
        ? await this.userModel.find({ _id: { $in: nameIds.map((id) => new Types.ObjectId(id)) } }, { firstName: 1, lastName: 1, username: 1 }).lean()
        : [];
    const nameOf = new Map(users.map((u) => [String(u._id), `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.username]));

    const teacherStats = teacherIds.map((id) => {
      const t = byTeacher.get(id);
      return {
        teacherId: id,
        name: nameOf.get(id) ?? id,
        groups: teacherGroups.get(id) ?? 0,
        students: teacherStudents.get(id)?.size ?? 0,
        avgScore: t ? avg(t) : null,
        attendanceRate: t ? rate(t) : null,
      };
    });
    const studentStats = studentRows.map(([id, t]) => ({
      studentId: id,
      name: nameOf.get(id) ?? id,
      avgScore: avg(t) as number,
      attendanceRate: rate(t),
    }));
    const teachers = topAndBottom(teacherStats, 3);
    const students = topAndBottom(studentStats, 5);

    return {
      totals: {
        programs: programs.length,
        runningGroups,
        activeStudents: activeStudentIds.size,
        teachers: teacherIds.length,
      },
      certificates: { issued: issuedCertificates.length, byType: certificatesByType },
      programs: programs
        .map((p) => {
          const agg = perProgram.get(String(p._id));
          let attended = 0;
          let counted = 0;
          for (const gid of agg?.groupIds ?? []) {
            const t = byGroup.get(gid);
            if (t) {
              attended += t.attended;
              counted += t.counted;
            }
          }
          return {
            programId: String(p._id),
            name: p.name,
            groups: agg?.groups ?? 0,
            runningGroups: agg?.running ?? 0,
            students: agg?.students.size ?? 0,
            attendanceRate: counted === 0 ? null : Math.round((attended / counted) * 100),
            certificates: certificatesByProgram.get(String(p._id)) ?? 0,
          };
        })
        .toSorted((a, b) => b.students - a.students),
      topTeachers: teachers.top,
      bottomTeachers: teachers.bottom,
      topStudents: students.top,
      bottomStudents: students.bottom,
    };
  }

  /** Managers and owners see every task of the organization; everyone else only their own (as on the My tasks page). */
  private _taskScope(userId: string, seesAll: boolean): FilterQuery<Task> {
    return seesAll ? {} : { assigneeId: new Types.ObjectId(userId) };
  }

  /** The first rows behind one "needs follow-up" count, oldest first, so the modal can show what is waiting. */
  async getAttentionItems(userId: string, orgId: string, key: AttentionKey, seesAllTasks = false): Promise<IAttentionItem[]> {
    const oid = new Types.ObjectId(orgId);
    const LIMIT = 10;
    type Detail = IAttentionItem['details'][number];
    const add = (list: Detail[], key: Detail['key'], value: string | null | undefined, format: Detail['format'] = 'text') => {
      if (value) list.push({ key, value, format });
    };
    const userNames = async (ids: (Types.ObjectId | null | undefined)[]) => {
      const wanted = [...new Set(ids.filter((id): id is Types.ObjectId => id != null).map(String))];
      if (wanted.length === 0) return new Map<string, string>();
      const users = await this.userModel
        .find({ _id: { $in: wanted.map((id) => new Types.ObjectId(id)) } })
        .select('_id firstName lastName')
        .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string }[]>();
      return new Map(users.map((u) => [String(u._id), `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim()]));
    };
    const groupInfo = async (ids: Types.ObjectId[]) => {
      const groups = await this.groupModel
        .find({ _id: { $in: ids } })
        .select(`_id ${GROUP_LABEL_FIELDS}`)
        .populate(GROUP_LABEL_POPULATE)
        .lean<(GroupLabelSource & { _id: Types.ObjectId })[]>();
      return new Map(groups.map((g) => [String(g._id), { ...g, label: groupLabel(g) }]));
    };

    switch (key) {
      case 'overdueTasks': {
        const tasks = await this.taskModel
          .find({
            organizationId: oid,
            status: TaskStatus.OPEN,
            dueAt: { $lt: new Date() },
            ...this._taskScope(userId, seesAllTasks),
          })
          // eslint-disable-next-line unicorn/no-array-sort -- Mongoose query sort, not Array#sort
          .sort({ dueAt: 1 })
          .limit(LIMIT)
          .lean<
            {
              _id: Types.ObjectId;
              groupId: Types.ObjectId;
              assigneeId: Types.ObjectId | null;
              escalationLevel: number;
              dueAt: Date;
              createdAt?: Date;
            }[]
          >();
        const groups = await groupInfo(tasks.map((t) => t.groupId));
        const names = await userNames(tasks.map((t) => t.assigneeId));
        return tasks.map((t) => {
          const group = groups.get(String(t.groupId));
          const details: Detail[] = [];
          add(details, 'group', group?.label);
          add(details, 'assignee', t.assigneeId ? names.get(String(t.assigneeId)) : null);
          add(details, 'level', String(t.escalationLevel));
          add(details, 'created', iso(t.createdAt), 'date');
          return { id: String(t._id), title: group?.label ?? '', meta: null, at: iso(t.dueAt), details };
        });
      }
      case 'contentAwaitingShariaReview': {
        const rows = await this.contentVersionModel.aggregate<{
          _id: Types.ObjectId;
          title: string;
          at: Date;
          version: number;
          createdBy: Types.ObjectId | null;
          contentStatus: ShariaStatus;
        }>([
          { $match: { organizationId: oid, shariaStatus: ShariaStatus.PENDING } },
          { $sort: { createdAt: 1 } },
          { $group: { _id: '$contentId', at: { $first: '$createdAt' }, version: { $first: '$version' }, createdBy: { $first: '$createdBy' } } },
          { $lookup: { from: 'course_contents', localField: '_id', foreignField: '_id', as: 'content' } },
          { $unwind: '$content' },
          { $match: { 'content.deletedAt': null } },
          { $project: { title: '$content.title', contentStatus: '$content.shariaStatus', at: 1, version: 1, createdBy: 1 } },
          { $sort: { at: 1 } },
          { $limit: LIMIT },
        ]);
        const names = await userNames(rows.map((r) => r.createdBy));
        return rows.map((r) => {
          const details: Detail[] = [];
          add(details, 'kind', r.contentStatus === ShariaStatus.APPROVED ? 'edit' : 'new');
          add(details, 'author', r.createdBy ? names.get(String(r.createdBy)) : null);
          add(details, 'version', String(r.version));
          add(details, 'created', iso(r.at), 'date');
          add(details, 'reviewer', 'sharia');
          return { id: String(r._id), title: r.title, meta: null, at: iso(r.at), details };
        });
      }
      case 'certificatesAwaitingReview': {
        const rows = await this.certificateModel
          .find({ organizationId: oid, status: CertificateStatus.NAME_REVIEW })
          // eslint-disable-next-line unicorn/no-array-sort -- Mongoose query sort, not Array#sort
          .sort({ createdAt: 1 })
          .limit(LIMIT)
          .lean<
            {
              _id: Types.ObjectId;
              nameAr: string;
              nameEn: string;
              type: string;
              groupId: Types.ObjectId;
              studentId: Types.ObjectId;
              createdAt?: Date;
            }[]
          >();
        const groups = await groupInfo(rows.map((c) => c.groupId));
        const names = await userNames(rows.map((c) => c.studentId));
        return rows.map((c) => {
          const details: Detail[] = [];
          add(details, 'student', names.get(String(c.studentId)));
          add(details, 'group', groups.get(String(c.groupId))?.label);
          add(details, 'type', c.type);
          add(details, 'created', iso(c.createdAt), 'date');
          add(details, 'reviewer', 'staff');
          return { id: String(c._id), title: c.nameAr || c.nameEn, meta: null, at: iso(c.createdAt), details };
        });
      }
      case 'receiptsAwaitingReview': {
        const rows = await this.familyPaymentModel
          .find({ organizationId: oid, status: FamilyPaymentState.PENDING_REVIEW })
          // eslint-disable-next-line unicorn/no-array-sort -- Mongoose query sort, not Array#sort
          .sort({ createdAt: 1 })
          .limit(LIMIT)
          .lean<{ _id: Types.ObjectId; amountMinor: number; currency: string; method: string; payerId: Types.ObjectId; createdAt?: Date }[]>();
        const names = await userNames(rows.map((p) => p.payerId));
        return rows.map((p) => {
          const details: Detail[] = [];
          add(details, 'payer', names.get(String(p.payerId)));
          add(details, 'method', p.method);
          add(details, 'created', iso(p.createdAt), 'date');
          add(details, 'reviewer', 'billing');
          return { id: String(p._id), title: `${(p.amountMinor / 100).toFixed(2)} ${p.currency}`, meta: null, at: iso(p.createdAt), details };
        });
      }
      case 'payStatementsAwaitingApproval': {
        const rows = await this.payStatementModel
          .find({ organizationId: oid, status: { $in: [PayStatementStatus.DRAFT, PayStatementStatus.APPROVED] } })
          // eslint-disable-next-line unicorn/no-array-sort -- Mongoose query sort, not Array#sort
          .sort({ createdAt: 1 })
          .limit(LIMIT)
          .lean<{ _id: Types.ObjectId; total: number; currency?: string; teacherId: Types.ObjectId; month: string; createdAt?: Date }[]>();
        const names = await userNames(rows.map((p) => p.teacherId));
        return rows.map((p) => {
          const details: Detail[] = [];
          add(details, 'teacher', names.get(String(p.teacherId)));
          add(details, 'month', p.month);
          add(details, 'created', iso(p.createdAt), 'date');
          add(details, 'reviewer', 'payroll');
          return { id: String(p._id), title: `${p.total} ${p.currency ?? ''}`.trim(), meta: null, at: iso(p.createdAt), details };
        });
      }
    }
  }

  /** Contents with a version waiting for review — new content and held-back edits, as the review queue lists them. */
  private async _contentAwaitingSharia(oid: Types.ObjectId): Promise<number> {
    const rows = await this.contentVersionModel.aggregate<{ n: number }>([
      { $match: { organizationId: oid, shariaStatus: ShariaStatus.PENDING } },
      { $group: { _id: '$contentId' } },
      { $lookup: { from: 'course_contents', localField: '_id', foreignField: '_id', as: 'content' } },
      { $match: { 'content.0': { $exists: true }, 'content.deletedAt': null } },
      { $count: 'n' },
    ]);
    return rows[0]?.n ?? 0;
  }

  async getAdminCounts(userId: string, orgId: string, _userSubjectPermissions: string[], seesAllTasks = false): Promise<IAdminDashboardCounts> {
    const oid = new Types.ObjectId(orgId);

    const [
      groupsByStatus,
      todaySessions,
      openTasks,
      overdueTasks,
      contentAwaitingShariaReview,
      receiptsAwaitingReview,
      outstandingBalance,
      payStatementsAwaitingApproval,
      certificatesAwaitingReview,
    ] = await Promise.all([
      this.groupModel.aggregate<{ _id: string; count: number }>([
        { $match: { organizationId: oid, deletedAt: null } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.sessionModel.aggregate<{ _id: string; count: number }>([
        { $match: { organizationId: oid, startsAt: this._todayRange(), deletedAt: null } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.taskModel.countDocuments({ organizationId: oid, status: TaskStatus.OPEN }),
      // Same set the "My tasks" page lists for this user.
      this.taskModel.countDocuments({
        organizationId: oid,
        status: TaskStatus.OPEN,
        dueAt: { $lt: new Date() },
        ...this._taskScope(userId, seesAllTasks),
      }),
      this._contentAwaitingSharia(oid),
      this.familyPaymentModel.countDocuments({ organizationId: oid, status: FamilyPaymentState.PENDING_REVIEW }),
      this._outstandingBalance(oid),
      this.payStatementModel.countDocuments({ organizationId: oid, status: { $in: [PayStatementStatus.DRAFT, PayStatementStatus.APPROVED] } }),
      this.certificateModel.countDocuments({ organizationId: oid, status: CertificateStatus.NAME_REVIEW }),
    ]);

    return {
      groupsByStatus: Object.fromEntries(groupsByStatus.map((g) => [g._id, g.count])),
      todaySessions: Object.fromEntries(todaySessions.map((s) => [s._id, s.count])),
      openTasks,
      overdueTasks,
      contentAwaitingShariaReview,
      receiptsAwaitingReview,
      outstandingBalance,
      payStatementsAwaitingApproval,
      certificatesAwaitingReview,
    };
  }

  async getTeacherDashboard(teacherId: string, orgId: string): Promise<ITeacherDashboardData> {
    const oid = new Types.ObjectId(orgId);
    const tid = new Types.ObjectId(teacherId);
    const now = new Date();
    const windowEnd = new Date(now);
    windowEnd.setDate(windowEnd.getDate() + 8);

    const sessions = await this.sessionModel
      .find({
        organizationId: oid,
        teacherId: tid,
        startsAt: { $gte: now, $lt: windowEnd },
        deletedAt: null,
      })
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
      .sort({ startsAt: 1 })
      .lean();

    const groupIds = [...new Set(sessions.map((s) => String(s.groupId)))];
    const groups =
      groupIds.length > 0 ? await this.groupModel.find({ _id: { $in: groupIds.map((id) => new Types.ObjectId(id)) } }, GROUP_LABEL_FIELDS).populate(GROUP_LABEL_POPULATE).lean() : [];
    const groupNameMap = Object.fromEntries(groups.map((g) => [String(g._id), groupLabel(g)]));

    const teacherSessions: ITeacherSession[] = sessions.map((s) => ({
      _id: String(s._id),
      groupId: String(s.groupId),
      groupName: groupNameMap[String(s.groupId)] ?? '',
      startsAt: (s.startsAt as Date).toISOString(),
      status: s.status,
      sessionNumber: (s as unknown as { sequence?: number }).sequence ?? 0,
      actionLabel: this._teacherActionLabel(s.status as string),
    }));

    return { sessions: teacherSessions };
  }

  async getParentDashboard(parentId: string, orgId: string): Promise<IParentDashboardData> {
    // A parent isn't tied to one organization, so an empty orgId means "across all of their children's orgs".
    const orgFilter = orgId ? { organizationId: new Types.ObjectId(orgId) } : {};
    const pid = new Types.ObjectId(parentId);
    const parentUser = await this.userModel.findById(pid).lean();
    const childIds = (parentUser?.childUsersIds ?? []).map((id) => new Types.ObjectId(String(id)));

    const children = await this.userModel
      .find({
        $or: [...(childIds.length > 0 ? [{ _id: { $in: childIds } }] : []), { parentUserId: pid }],
        deletedAt: null,
      })
      .lean();

    if (children.length === 0) {
      return { children: [] };
    }

    const now = new Date();

    const childCards: IParentChildCard[] = await Promise.all(
      children.map(async (child) => {
        const studentOid = new Types.ObjectId(String(child._id));

        // 1. Groups enrolled in this organization
        const groups = await this.groupModel
          .find({
            ...orgFilter,
            'students.studentId': studentOid,
            deletedAt: null,
          })
          .populate(GROUP_LABEL_POPULATE)
          .lean();

        const groupCards: IGroupCard[] = await Promise.all(
          groups.map(async (g) => {
            const nextSession = await this.sessionModel
              .findOne({
                groupId: g._id,
                startsAt: { $gte: now },
                deletedAt: null,
              })
              // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
              .sort({ startsAt: 1 })
              .lean();

            return {
              groupId: String(g._id),
              groupName: groupLabel(g),
              nextSession: nextSession
                ? {
                    _id: String(nextSession._id),
                    groupId: String(g._id),
                    groupName: groupLabel(g),
                    startsAt: (nextSession.startsAt as Date).toISOString(),
                    status: nextSession.status,
                    sessionNumber: (nextSession as unknown as { sequence?: number }).sequence ?? 0,
                  }
                : null,
            };
          })
        );

        // 2. Latest session report evaluation
        const latestSessionWithReport = await this.sessionModel
          .findOne({
            ...orgFilter,
            'report.evaluations.studentId': studentOid,
            deletedAt: null,
          })
          // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
          .sort({ startsAt: -1 })
          .lean();

        let latestEvaluation: ILatestEvaluation | null = null;
        if (latestSessionWithReport?.report?.evaluations) {
          const ev = latestSessionWithReport.report.evaluations.find((e) => String(e.studentId) === String(child._id));
          if (ev) {
            latestEvaluation = {
              sessionId: String(latestSessionWithReport._id),
              sessionNumber: (latestSessionWithReport as unknown as { sequence?: number }).sequence ?? 0,
              scores: {
                participation: ev.participation,
                understanding: ev.understanding,
                behavior: ev.behavior,
                homework: ev.homework,
              },
              comment: ev.note,
            };
          }
        }

        // 3. Action items
        const actionItems: IActionItem[] = [];

        // Check for certificate name review
        const certNeedingReview = await this.certificateModel
          .findOne({
            ...orgFilter,
            studentId: studentOid,
            status: CertificateStatus.NAME_REVIEW,
          })
          .lean();

        if (certNeedingReview) {
          actionItems.push({
            type: 'CERT_NAME_REVIEW',
            certificateId: String(certNeedingReview._id),
            groupId: String(certNeedingReview.groupId),
          });
        }

        // Check for rejected payment receipts
        const rejectedPayment = await this.familyPaymentModel
          .findOne({
            ...orgFilter,
            familyId: pid,
            status: FamilyPaymentState.REJECTED,
          })
          .lean();

        if (rejectedPayment) {
          actionItems.push({
            type: 'RECEIPT_REJECTED',
            familyPaymentId: String(rejectedPayment._id),
          });
        }

        return {
          studentId: String(child._id),
          studentName: `${child.firstName ?? ''} ${child.lastName ?? ''}`.trim() || child.username,
          groupCards,
          latestEvaluation,
          actionItems,
        };
      })
    );

    return { children: childCards };
  }

  private _todayRange() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { $gte: start, $lt: end };
  }

  private _teacherActionLabel(status: string): ITeacherSession['actionLabel'] {
    if (status === SessionStatus.SCHEDULED) return 'TAKE_ATTENDANCE';
    if (status === SessionStatus.REPORT_PENDING) return 'SUBMIT_REPORT';
    return null;
  }

  private async _outstandingBalance(oid: Types.ObjectId): Promise<IBalanceEntry[]> {
    const rows = await this.ledgerEntryModel.aggregate<{
      _id: { currency: string; type: LedgerEntryType };
      total: number;
    }>([
      { $match: { organizationId: oid } },
      {
        $group: {
          _id: { currency: '$currency', type: '$type' },
          total: { $sum: { $multiply: ['$amountMinor', '$direction'] } },
        },
      },
    ]);

    const balanceMap = new Map<string, number>();
    for (const row of rows) {
      const current = balanceMap.get(row._id.currency) ?? 0;
      if (row._id.type === LedgerEntryType.CHARGE || row._id.type === LedgerEntryType.ADJUSTMENT) {
        balanceMap.set(row._id.currency, current + row.total);
      } else if (row._id.type === LedgerEntryType.PAYMENT) {
        balanceMap.set(row._id.currency, current - row.total);
      }
    }

    return [...balanceMap.entries()].filter(([_, amount]) => amount > 0).map(([currency, amount]) => ({ currency, amount }));
  }
}
