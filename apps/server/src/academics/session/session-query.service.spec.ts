import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import {
  AcademicsErrors,
  AttendanceStatus,
  GroupStudentStatus,
  MeetingProvider,
  ParentErrors,
  PresenceRole,
  Roles,
  SessionStatus,
} from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { SessionQueryService } from './session-query.service';

const ORG = '64b0000000000000000000bb';
const id = (n: number) => new Types.ObjectId(`64b0000000000000000000${String(n).padStart(2, '0')}`);
const TEACHER = id(1);
const CHILD_A = id(2);
const CHILD_B = id(3);
const WITHDRAWN = id(4);
const GROUP = id(10);
const SESSION = id(11);

const actorOf = (roleName: Roles, _id = String(id(90)), additionalRoles: Roles[] = []): AcademicsActor => ({
  _id,
  organizationId: ORG,
  roleName,
  additionalRoles,
});

const lean = (over: Record<string, unknown> = {}) => ({
  _id: SESSION,
  organizationId: new Types.ObjectId(ORG),
  groupId: GROUP,
  teacherId: TEACHER,
  sequence: 1,
  startsAt: new Date('2026-10-12T10:00:00Z'),
  endsAt: new Date('2026-10-12T11:00:00Z'),
  status: SessionStatus.COMPLETED,
  attendance: [
    { studentId: CHILD_A, status: AttendanceStatus.PRESENT, note: 'on time', markedBy: TEACHER, markedAt: new Date() },
    { studentId: CHILD_B, status: AttendanceStatus.ABSENT, note: 'sick', markedBy: TEACHER, markedAt: new Date() },
  ],
  report: {
    evaluations: [
      { studentId: CHILD_A, participation: 5, understanding: 5, behavior: 5, homework: 5, note: 'great' },
      { studentId: CHILD_B, participation: 1, understanding: 1, behavior: 1, homework: 1, note: 'struggling' },
    ],
    summary: 'class summary',
    submittedBy: TEACHER,
    submittedAt: new Date('2026-10-12T11:30:00Z'),
  },
  ...over,
});

function setup() {
  const sessionModel = { find: jest.fn(), findOne: jest.fn() };
  const groupModel = { find: jest.fn(), findOne: jest.fn() };
  const userModel = { find: jest.fn(), findOne: jest.fn() };
  const presenceModel = { find: jest.fn().mockReturnValue(mockQuery([])) };
  const parentService = { validateParentChildLink: jest.fn().mockResolvedValue(undefined as never) };
  groupModel.find.mockReturnValue(mockQuery([{ _id: GROUP, program: { name: 'Group A' } }]));
  userModel.find.mockReturnValue(mockQuery([]));
  const service = new SessionQueryService(
    sessionModel as never,
    groupModel as never,
    userModel as never,
    presenceModel as never,
    parentService as never
  );
  return { service, sessionModel, groupModel, userModel, presenceModel, parentService };
}

describe('SessionQueryService.findAll', () => {
  it('scopes organization staff by organizationId and applies the requested filters before it', async () => {
    const { service, sessionModel } = setup();
    sessionModel.find.mockReturnValue(mockQuery([]));
    await service.findAll(actorOf(Roles.ADMIN), { groupId: String(GROUP), from: '2026-10-01T00:00:00Z', to: '2026-11-01T00:00:00Z' });
    const filter = sessionModel.find.mock.calls[0][0];
    expect(filter.$and[0]).toEqual({ groupId: GROUP, startsAt: { $gte: new Date('2026-10-01T00:00:00Z'), $lt: new Date('2026-11-01T00:00:00Z') } });
    expect(filter.$and[2]).toEqual({ organizationId: new Types.ObjectId(ORG) });
  });

  it("limits a teacher to their own sessions even when another teacher's id is requested", async () => {
    const { service, sessionModel } = setup();
    sessionModel.find.mockReturnValue(mockQuery([]));
    await service.findAll(actorOf(Roles.INSTRUCTOR, String(TEACHER)), { teacherId: String(id(77)) });
    const filter = sessionModel.find.mock.calls[0][0];
    expect(filter.$and[2]).toEqual({ teacherId: TEACHER });
  });

  it('matches the derived status: REPORT_PENDING also finds ended SCHEDULED sessions', async () => {
    const { service, sessionModel } = setup();
    sessionModel.find.mockReturnValue(mockQuery([]));
    await service.findAll(actorOf(Roles.SUPERVISOR), { status: SessionStatus.REPORT_PENDING });
    expect(sessionModel.find.mock.calls[0][0].$and[1].$or).toHaveLength(2);
  });

  it('reports the effective status, group name, and meeting provider', async () => {
    const { service, sessionModel, groupModel } = setup();
    groupModel.find.mockReturnValue(mockQuery([{ _id: GROUP, program: { name: 'Group A' }, meetingProvider: MeetingProvider.AGORA }]));
    sessionModel.find.mockReturnValue(mockQuery([lean({ status: SessionStatus.SCHEDULED, report: null, endsAt: new Date(Date.now() - 60_000) })]));
    const [view] = await service.findAll(actorOf(Roles.SUPERVISOR), {});
    expect(view.status).toBe(SessionStatus.REPORT_PENDING);
    expect(view.groupName).toBe('Group A');
    expect(view.meetingProvider).toBe(MeetingProvider.AGORA);
  });

  it("carries the group's meeting provider on each row so a list can offer Join", async () => {
    const { service, sessionModel, groupModel } = setup();
    groupModel.find.mockReturnValue(mockQuery([{ _id: GROUP, program: { name: 'Group A' }, meetingProvider: MeetingProvider.AGORA }]));
    sessionModel.find.mockReturnValue(mockQuery([lean({ status: SessionStatus.SCHEDULED, report: null })]));
    const [view] = await service.findAll(actorOf(Roles.SUPERVISOR), {});
    expect(view.meetingProvider).toBe(MeetingProvider.AGORA);
    expect(groupModel.find.mock.results.at(-1)?.value.select).toHaveBeenCalledWith(expect.stringContaining('meetingProvider'));
  });

  it("a parent receives only their own child's rows and never the class summary", async () => {
    const { service, sessionModel, groupModel, userModel, parentService } = setup();
    userModel.findOne.mockReturnValue(mockQuery({ childUsersIds: [CHILD_A] }));
    groupModel.find.mockReturnValueOnce(mockQuery([{ _id: GROUP }])).mockReturnValue(mockQuery([{ _id: GROUP, program: { name: 'Group A' } }]));
    sessionModel.find.mockReturnValue(mockQuery([lean()]));
    const parent = actorOf(Roles.PARENT);
    const [view] = await service.findAll(parent, { childId: String(CHILD_A) });

    expect(parentService.validateParentChildLink).toHaveBeenCalledWith(new Types.ObjectId(parent._id), CHILD_A);
    expect(view.attendance.map((a) => String(a.studentId))).toEqual([String(CHILD_A)]);
    expect(view.report?.evaluations.map((e) => String(e.studentId))).toEqual([String(CHILD_A)]);
    expect(view.report?.summary).toBeUndefined();
    const text = JSON.stringify(view);
    expect(text).not.toContain('struggling');
    expect(text).not.toContain('sick');
    expect(String(sessionModel.find.mock.calls[0][0].$and[2].groupId.$in[0])).toBe(String(GROUP));
  });

  it("rejects a parent asking for another family's child before reading any session", async () => {
    const { service, sessionModel, parentService } = setup();
    parentService.validateParentChildLink.mockRejectedValue(new ForbiddenException(ParentErrors.CHILD_NOT_LINKED));
    await expect(service.findAll(actorOf(Roles.PARENT), { childId: String(CHILD_B) })).rejects.toThrow(ParentErrors.CHILD_NOT_LINKED);
    expect(sessionModel.find).not.toHaveBeenCalled();
  });

  it('an accountant sees attendance without notes and no evaluations', async () => {
    const { service, sessionModel } = setup();
    sessionModel.find.mockReturnValue(mockQuery([lean()]));
    const [view] = await service.findAll(actorOf(Roles.ACCOUNTANT), {});
    expect(view.attendance).toHaveLength(2);
    expect(view.attendance.every((a) => a.note === undefined)).toBe(true);
    expect(view.report?.evaluations).toEqual([]);
    expect(JSON.stringify(view)).not.toContain('class summary');
  });

  it('shows the full session to its own teacher even when they are also an accountant', async () => {
    const { service, sessionModel } = setup();
    sessionModel.find.mockReturnValue(mockQuery([lean()]));
    const [view] = await service.findAll(actorOf(Roles.ACCOUNTANT, String(TEACHER), [Roles.INSTRUCTOR]), {});
    expect(view.report?.evaluations).toHaveLength(2);
  });

  it('returns nothing for roles with no session scope', async () => {
    const { service, sessionModel } = setup();
    expect(await service.findAll(actorOf(Roles.HR), {})).toEqual([]);
    expect(sessionModel.find).not.toHaveBeenCalled();
  });
});

describe('SessionQueryService.findOne', () => {
  it('404s when the session is outside the actor scope', async () => {
    const { service, sessionModel } = setup();
    sessionModel.findOne.mockReturnValue(mockQuery(null));
    await expect(service.findOne(actorOf(Roles.SUPERVISOR), String(SESSION))).rejects.toThrow(
      new NotFoundException(AcademicsErrors.SESSION_NOT_FOUND)
    );
    await expect(service.findOne(actorOf(Roles.HR), String(SESSION))).rejects.toThrow(new NotFoundException(AcademicsErrors.SESSION_NOT_FOUND));
  });

  it('builds the roster from ACTIVE students only and names everyone involved', async () => {
    const { service, sessionModel, groupModel, userModel } = setup();
    sessionModel.findOne.mockReturnValue(mockQuery(lean()));
    groupModel.findOne.mockReturnValue(
      mockQuery({
        program: { name: 'Group A' },
        students: [
          { studentId: CHILD_A, status: GroupStudentStatus.ACTIVE },
          { studentId: CHILD_B },
          { studentId: WITHDRAWN, status: GroupStudentStatus.WITHDRAWN },
        ],
      })
    );
    userModel.find.mockReturnValue(mockQuery([{ _id: CHILD_A, firstName: 'Amal', lastName: 'K' }]));
    const view = await service.findOne(actorOf(Roles.SUPERVISOR), String(SESSION));
    expect(view.roster).toEqual([String(CHILD_A), String(CHILD_B)]);
    expect(view.people[String(CHILD_A)]).toBe('Amal K');
    expect(view.groupName).toBe('Group A');
  });

  it('limits a family roster to their own child', async () => {
    const { service, sessionModel, groupModel, userModel } = setup();
    sessionModel.findOne.mockReturnValue(mockQuery(lean()));
    groupModel.find.mockReturnValue(mockQuery([{ _id: GROUP }]));
    groupModel.findOne.mockReturnValue(mockQuery({ program: { name: 'Group A' }, students: [{ studentId: CHILD_A }, { studentId: CHILD_B }] }));
    userModel.find.mockReturnValue(mockQuery([]));
    const view = await service.findOne(actorOf(Roles.STUDENT, String(CHILD_A)), String(SESSION));
    expect(view.roster).toEqual([String(CHILD_A)]);
  });
});

describe('SessionQueryService.findOne presence and meeting provider', () => {
  const presenceRows = [
    {
      userId: CHILD_A,
      role: PresenceRole.STUDENT,
      firstJoinedAt: new Date('2026-10-12T10:03:00Z'),
      lastSeenAt: new Date('2026-10-12T10:33:00Z'),
      segments: [{ joinedAt: new Date('2026-10-12T10:03:00Z'), leftAt: null }],
    },
  ];

  function withPresence() {
    const ctx = setup();
    ctx.sessionModel.findOne.mockReturnValue(mockQuery(lean()));
    ctx.groupModel.findOne.mockReturnValue(
      mockQuery({ program: { name: 'Group A' }, meetingProvider: MeetingProvider.AGORA, students: [{ studentId: CHILD_A }] })
    );
    ctx.presenceModel.find.mockReturnValue(mockQuery(presenceRows));
    return ctx;
  }

  it('gives staff each participant first join and minutes in the call, counted to the last heartbeat', async () => {
    const { service } = withPresence();
    const view = await service.findOne(actorOf(Roles.SUPERVISOR), String(SESSION));
    expect(view.meetingProvider).toBe(MeetingProvider.AGORA);
    expect(view.presence).toEqual([
      { userId: String(CHILD_A), role: PresenceRole.STUDENT, firstJoinedAt: new Date('2026-10-12T10:03:00Z'), totalSeconds: 1800 },
    ]);
  });

  it("the session's own teacher sees the presence rows too", async () => {
    const { service } = withPresence();
    const view = await service.findOne(actorOf(Roles.INSTRUCTOR, String(TEACHER)), String(SESSION));
    expect(view.presence).toHaveLength(1);
  });

  it('accountants and families get no presence rows, and the presence query is not even made', async () => {
    const accountant = withPresence();
    expect((await accountant.service.findOne(actorOf(Roles.ACCOUNTANT), String(SESSION))).presence).toEqual([]);
    expect(accountant.presenceModel.find).not.toHaveBeenCalled();

    const family = withPresence();
    family.groupModel.find.mockReturnValue(mockQuery([{ _id: GROUP }]));
    expect((await family.service.findOne(actorOf(Roles.STUDENT, String(CHILD_A)), String(SESSION))).presence).toEqual([]);
    expect(family.presenceModel.find).not.toHaveBeenCalled();
  });
});

describe('SessionQueryService supervisor scope', () => {
  const SUPERVISOR = id(5);
  const supervisor = actorOf(Roles.SUPERVISOR, String(SUPERVISOR));

  it('limits a supervisor to the groups they supervise', async () => {
    const { service, sessionModel, groupModel } = setup();
    groupModel.find.mockReturnValue(mockQuery([{ _id: GROUP }, { _id: id(12) }]));
    sessionModel.find.mockReturnValue(mockQuery([]));
    await service.findAll(supervisor, {});
    const filter = sessionModel.find.mock.calls[0][0];
    expect(filter.$and[2]).toEqual({ organizationId: new Types.ObjectId(ORG), $or: [{ groupId: { $in: [GROUP, id(12)] } }] });
    expect(groupModel.find.mock.calls[0][0]).toMatchObject({ organizationId: new Types.ObjectId(ORG), supervisorId: SUPERVISOR });
  });

  it('a supervisor with no groups sees nothing, never the whole organization', async () => {
    const { service, sessionModel, groupModel } = setup();
    groupModel.find.mockReturnValue(mockQuery([]));
    sessionModel.find.mockReturnValue(mockQuery([]));
    await service.findAll(supervisor, {});
    expect(sessionModel.find.mock.calls[0][0].$and[2]).toEqual({ organizationId: new Types.ObjectId(ORG), $or: [{ groupId: { $in: [] } }] });
  });

  it('adds the sessions they teach when the supervisor is also an instructor', async () => {
    const { service, sessionModel, groupModel } = setup();
    groupModel.find.mockReturnValue(mockQuery([{ _id: GROUP }]));
    sessionModel.find.mockReturnValue(mockQuery([]));
    await service.findAll(actorOf(Roles.SUPERVISOR, String(SUPERVISOR), [Roles.INSTRUCTOR]), {});
    expect(sessionModel.find.mock.calls[0][0].$and[2].$or).toEqual([{ groupId: { $in: [GROUP] } }, { teacherId: SUPERVISOR }]);
  });

  it("404s a session id outside the supervisor's groups", async () => {
    const { service, sessionModel, groupModel } = setup();
    groupModel.find.mockReturnValue(mockQuery([]));
    sessionModel.findOne.mockReturnValue(mockQuery(null));
    await expect(service.findOne(supervisor, String(SESSION))).rejects.toThrow(new NotFoundException(AcademicsErrors.SESSION_NOT_FOUND));
  });
});

describe('SessionQueryService attendance rights, history and supervisor visits', () => {
  const SUPERVISOR = id(5);
  const OBSERVER = id(6);
  const history = [
    { at: new Date('2026-10-12T10:05:00Z'), by: CHILD_A, target: 'STUDENT', userId: CHILD_A, from: null, to: AttendanceStatus.PRESENT, source: 'AUTO' },
  ];
  const rows = [
    {
      _id: id(40),
      userId: CHILD_A,
      role: PresenceRole.STUDENT,
      firstJoinedAt: new Date('2026-10-12T10:03:00Z'),
      lastSeenAt: new Date('2026-10-12T10:33:00Z'),
      segments: [{ joinedAt: new Date('2026-10-12T10:03:00Z'), leftAt: null }],
    },
    {
      _id: id(41),
      userId: OBSERVER,
      role: PresenceRole.SUPERVISOR,
      firstJoinedAt: new Date('2026-10-12T10:10:00Z'),
      lastSeenAt: new Date('2026-10-12T10:20:00Z'),
      segments: [{ joinedAt: new Date('2026-10-12T10:10:00Z'), leftAt: new Date('2026-10-12T10:20:00Z') }],
    },
  ];

  function detail() {
    const ctx = setup();
    ctx.sessionModel.findOne.mockReturnValue(mockQuery(lean({ attendanceLog: history })));
    ctx.groupModel.find.mockReturnValue(mockQuery([{ _id: GROUP }]));
    ctx.groupModel.findOne.mockReturnValue(mockQuery({ program: { name: 'Group A' }, supervisorId: SUPERVISOR, students: [{ studentId: CHILD_A }] }));
    ctx.presenceModel.find.mockReturnValue(mockQuery(rows));
    ctx.userModel.find.mockReturnValue(mockQuery([{ _id: OBSERVER, firstName: 'Omar', lastName: 'S' }]));
    return ctx;
  }

  it('returns the rights with every session in a list, and never the heavy history', async () => {
    const { service, sessionModel, groupModel } = setup();
    groupModel.find.mockReturnValue(mockQuery([{ _id: GROUP, supervisorId: SUPERVISOR, program: { name: 'Group A' } }]));
    sessionModel.find.mockReturnValue(mockQuery([lean({ attendanceLog: history, status: SessionStatus.REPORT_PENDING })]));
    const [row] = await service.findAll(actorOf(Roles.ADMIN), {});
    expect(row.rights).toMatchObject({ canEditStudents: true, canEditInstructor: true });
    expect(row.supervisorId).toBe(String(SUPERVISOR));
    expect(row.attendanceLog).toBeUndefined();
  });

  it('tells staff how many active students the session has, so a list can show 8/10, and tells families nothing about the class size', async () => {
    const staff = setup();
    staff.groupModel.find.mockReturnValue(
      mockQuery([
        {
          _id: GROUP,
          supervisorId: SUPERVISOR,
          students: [{ studentId: CHILD_A }, { studentId: CHILD_B, status: GroupStudentStatus.ACTIVE }, { studentId: WITHDRAWN, status: GroupStudentStatus.WITHDRAWN }],
        },
      ])
    );
    staff.sessionModel.find.mockReturnValue(mockQuery([lean()]));
    const [row] = await staff.service.findAll(actorOf(Roles.ADMIN), {});
    expect(row.rosterSize).toBe(2);

    const family = setup();
    family.groupModel.find.mockReturnValue(mockQuery([{ _id: GROUP, students: [{ studentId: CHILD_A }, { studentId: CHILD_B }] }]));
    family.sessionModel.find.mockReturnValue(mockQuery([lean()]));
    const [familyRow] = await family.service.findAll(actorOf(Roles.STUDENT, String(CHILD_A)), {});
    expect(familyRow.rosterSize).toBeUndefined();
  });

  it('admins get the history and the supervisor visits, and the visit rows are not in the shared presence list', async () => {
    const { service } = detail();
    const view = await service.findOne(actorOf(Roles.ADMIN), String(SESSION));
    expect(view.rights).toMatchObject({ canSeeSupervisorVisits: true, canEditSupervisorVisits: true, canSeeHistory: true });
    expect(view.attendanceLog).toHaveLength(1);
    expect(view.presence.map((p) => p.role)).toEqual([PresenceRole.STUDENT]);
    expect(view.supervisorVisits).toEqual([
      expect.objectContaining({ id: String(id(41)), userId: String(OBSERVER), userName: 'Omar S', minutes: 10, source: 'AUTO' }),
    ]);
  });

  it('the group supervisor gets the history but never the supervisor visits, not even their own', async () => {
    const { service } = detail();
    const view = await service.findOne(actorOf(Roles.SUPERVISOR, String(SUPERVISOR)), String(SESSION));
    expect(view.rights).toMatchObject({ canEditStudents: true, canEditInstructor: true, canSeeSupervisorVisits: false, canSeeHistory: true });
    expect(view.attendanceLog).toHaveLength(1);
    expect(view.supervisorVisits).toBeUndefined();
    expect(view.presence.map((p) => p.role)).toEqual([PresenceRole.STUDENT]);
  });

  it('the session instructor gets the history, no visits and no right to edit their own attendance', async () => {
    const { service } = detail();
    const view = await service.findOne(actorOf(Roles.INSTRUCTOR, String(TEACHER)), String(SESSION));
    expect(view.attendanceLog).toHaveLength(1);
    expect(view.supervisorVisits).toBeUndefined();
    expect(view.rights).toMatchObject({ canEditInstructor: false, instructorBlockedReason: 'SELF' });
  });

  it('accountants and families get no history and no visits', async () => {
    const accountant = detail();
    const view = await accountant.service.findOne(actorOf(Roles.ACCOUNTANT), String(SESSION));
    expect(view.attendanceLog).toBeUndefined();
    expect(view.supervisorVisits).toBeUndefined();
    expect(view.rights).toMatchObject({ canEditStudents: false, canSeeHistory: false });
  });

  it('asks only for visits that were not removed', async () => {
    const { service, presenceModel } = detail();
    await service.findOne(actorOf(Roles.ADMIN), String(SESSION));
    expect(presenceModel.find.mock.calls[0][0]).toEqual({ sessionId: SESSION, removedAt: null });
  });
});
