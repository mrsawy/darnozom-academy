import { Types } from 'mongoose';
import { AttendanceStatus, GroupStudentStatus, MyWorkKind, MyWorkRole, Roles, SessionStatus } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { MyWorkService } from './my-work.service';

const ORG = '64b0000000000000000000bb';
const id = (n: number) => new Types.ObjectId(`64b0000000000000000000${String(n).padStart(2, '0')}`);
const GROUP = id(10);
const TEACHER = id(1);
const AMAL = id(2);
const SUPERVISOR = id(5);
const NOW = new Date('2026-12-24T12:00:00Z');

const actorOf = (roleName: Roles, _id: Types.ObjectId, additionalRoles: Roles[] = [], organizationId = ORG): AcademicsActor => ({
  _id: String(_id),
  organizationId,
  roleName,
  additionalRoles,
});

const endedWithoutReport = {
  _id: id(11),
  groupId: GROUP,
  teacherId: TEACHER,
  sequence: 4,
  startsAt: new Date('2026-12-23T09:00:00Z'),
  endsAt: new Date('2026-12-23T10:00:00Z'),
  status: SessionStatus.REPORT_PENDING,
  teacherAttendance: AttendanceStatus.PRESENT,
  attendance: [{ studentId: AMAL, status: AttendanceStatus.ABSENT }],
  report: null,
  supervisorReports: [],
};

const groupRow = { _id: GROUP, supervisorId: SUPERVISOR, students: [{ studentId: AMAL, status: GroupStudentStatus.ACTIVE }], schedule: [] };

function setup(hidden: string[] = []) {
  const sessionModel = { find: jest.fn().mockReturnValue(mockQuery([endedWithoutReport])) };
  const groupModel = { find: jest.fn().mockReturnValue(mockQuery([groupRow])), countDocuments: jest.fn().mockReturnValue(mockQuery(1)) };
  const userModel = {
    find: jest.fn().mockReturnValue(
      mockQuery([
        { _id: AMAL, firstName: 'Amal', lastName: 'K' },
        { _id: TEACHER, firstName: 'Tariq', lastName: 'M' },
        { _id: SUPERVISOR, firstName: 'Sara', lastName: 'S' },
      ])
    ),
  };
  const evaluationModel = { find: jest.fn().mockReturnValue(mockQuery([])) };
  const tasks = { findMine: jest.fn().mockResolvedValue([]) };
  const hiddenModel = {
    find: jest.fn().mockReturnValue(mockQuery(hidden.map((itemId) => ({ itemId })))),
    bulkWrite: jest.fn().mockResolvedValue({}),
    deleteMany: jest.fn().mockReturnValue(mockQuery({ deletedCount: 1 })),
  };
  const service = new MyWorkService(
    sessionModel as never,
    groupModel as never,
    userModel as never,
    evaluationModel as never,
    hiddenModel as never,
    tasks as never
  );
  return { service, sessionModel, groupModel, tasks, hiddenModel };
}

describe('MyWorkService', () => {
  it('builds the instructor section from the sessions they teach in the organization', async () => {
    const { service, sessionModel } = setup();
    const view = await service.build(actorOf(Roles.INSTRUCTOR, TEACHER), NOW);
    expect(view.sections.map((section) => section.role)).toEqual([MyWorkRole.INSTRUCTOR]);
    expect(sessionModel.find.mock.calls[0][0]).toMatchObject({ organizationId: new Types.ObjectId(ORG), teacherId: TEACHER });
    const report = view.sections[0].items.find((entry) => entry.kind === MyWorkKind.INSTRUCTOR_SUBMIT_REPORT);
    expect(report).toMatchObject({ sessionSequence: 4, details: { studentsToScore: 1, attendanceComplete: true } });
    expect(view.sections[0].attendance.self).toMatchObject({ sessions: 1, present: 1 });
    expect(view.sections[0].groupCount).toBe(1);
  });

  it('builds the supervisor section from the groups they supervise, with their pre-start tasks', async () => {
    const { service, groupModel, tasks } = setup();
    const view = await service.build(actorOf(Roles.SUPERVISOR, SUPERVISOR), NOW);
    expect(view.sections.map((section) => section.role)).toEqual([MyWorkRole.SUPERVISOR]);
    expect(groupModel.find.mock.calls[0][0]).toMatchObject({ organizationId: new Types.ObjectId(ORG), supervisorId: SUPERVISOR });
    expect(tasks.findMine).toHaveBeenCalled();
    const kinds = view.sections[0].items.map((entry) => entry.kind);
    expect(kinds).toEqual(expect.arrayContaining([MyWorkKind.SUPERVISOR_EVALUATE_SESSION, MyWorkKind.SUPERVISOR_FOLLOW_UP_REPORT]));
    expect(view.sections[0].items[0].teacherName).toBe('Tariq M');
  });

  it('finds a student by group membership, without requiring an organization', async () => {
    const { service, groupModel } = setup();
    const view = await service.build(actorOf(Roles.STUDENT, AMAL, [], ''), NOW);
    expect(view.sections.map((section) => section.role)).toEqual([MyWorkRole.STUDENT]);
    expect(groupModel.find.mock.calls[0][0]).not.toHaveProperty('organizationId');
    expect(view.sections[0].items.map((entry) => entry.kind)).toEqual([MyWorkKind.STUDENT_MISSED_SESSION]);
    expect(view.sections[0].attendance.self).toMatchObject({ sessions: 1, absent: 1, rate: 0 });
  });

  it('gives one section per role to a supervisor who also teaches, and none to other roles', async () => {
    const { service } = setup();
    const both = await service.build(actorOf(Roles.SUPERVISOR, SUPERVISOR, [Roles.INSTRUCTOR]), NOW);
    expect(both.sections.map((section) => section.role)).toEqual([MyWorkRole.INSTRUCTOR, MyWorkRole.SUPERVISOR]);
    const accountant = await service.build(actorOf(Roles.ACCOUNTANT, id(70)), NOW);
    expect(accountant.sections).toEqual([]);
  });

  it('moves hidden tasks out of the list and the counts, and keeps them for restoring', async () => {
    const reportId = `${MyWorkKind.INSTRUCTOR_SUBMIT_REPORT}:${endedWithoutReport._id}`;
    const { service } = setup([reportId]);
    const [section] = (await service.build(actorOf(Roles.INSTRUCTOR, TEACHER), NOW)).sections;
    expect(section.items.map((entry) => entry.id)).not.toContain(reportId);
    expect(section.hiddenItems.map((entry) => entry.id)).toEqual([reportId]);
    expect(Object.values(section.counts).reduce((sum, count) => sum + count, 0)).toBe(section.items.length);
  });

  it('records hidden tasks for the caller only, once each, and restores them', async () => {
    const { service, hiddenModel } = setup();
    const actor = actorOf(Roles.INSTRUCTOR, TEACHER);
    await expect(service.hide(actor, ['A:1', 'A:1', 'B:2'])).resolves.toEqual({ hidden: 2 });
    const ops = hiddenModel.bulkWrite.mock.calls[0][0];
    expect(ops).toHaveLength(2);
    expect(ops[0].updateOne).toMatchObject({ filter: { userId: TEACHER, itemId: 'A:1' }, upsert: true });
    await expect(service.unhide(actor, ['A:1'])).resolves.toEqual({ restored: 1 });
    expect(hiddenModel.deleteMany).toHaveBeenCalledWith({ userId: TEACHER, itemId: { $in: ['A:1'] } });
  });
});
