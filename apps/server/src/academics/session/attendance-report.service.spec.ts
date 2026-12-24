import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AcademicsErrors, AttendanceStatus, Roles, SessionStatus } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { AttendanceReportService, REPORT_SESSION_CAP } from './attendance-report.service';

const ORG = '64b0000000000000000000bb';
const id = (n: number) => new Types.ObjectId(`64b0000000000000000000${String(n).padStart(2, '0')}`);
const GROUP = id(10);
const TEACHER = id(1);
const A = id(2);
const SUPERVISOR = id(5);
const NOW = new Date('2026-12-24T12:00:00Z');

const actorOf = (roleName: Roles, _id = String(id(90)), additionalRoles: Roles[] = []): AcademicsActor => ({ _id, organizationId: ORG, roleName, additionalRoles });

const sessionRow = (over: Record<string, unknown> = {}) => ({
  _id: id(11),
  groupId: GROUP,
  teacherId: TEACHER,
  startsAt: new Date('2026-12-10T09:00:00Z'),
  endsAt: new Date('2026-12-10T10:00:00Z'),
  status: SessionStatus.COMPLETED,
  teacherAttendance: AttendanceStatus.PRESENT,
  attendance: [{ studentId: A, status: AttendanceStatus.PRESENT }],
  ...over,
});

function setup(sessions: unknown[] = [sessionRow()]) {
  const sessionModel = { find: jest.fn().mockReturnValue(mockQuery(sessions)) };
  const groupModel = { find: jest.fn().mockReturnValue(mockQuery([{ _id: GROUP, students: [{ studentId: A }] }])) };
  const userModel = {
    find: jest.fn().mockReturnValue(
      mockQuery([
        { _id: A, firstName: 'Amal', lastName: 'K' },
        { _id: TEACHER, firstName: 'Tariq', lastName: 'M' },
      ])
    ),
  };
  return { service: new AttendanceReportService(sessionModel as never, groupModel as never, userModel as never), sessionModel, groupModel, userModel };
}

describe('AttendanceReportService scope', () => {
  const forbidden = new ForbiddenException(AcademicsErrors.ATTENDANCE_NOT_ALLOWED);

  it('lets admins read the whole organization, with the requested filters applied before the scope', async () => {
    const { service, sessionModel } = setup();
    await service.report(actorOf(Roles.ADMIN), { groupBy: 'student', groupId: String(GROUP), from: '2026-12-01T00:00:00Z', to: '2027-01-01T00:00:00Z' }, NOW);
    const filter = sessionModel.find.mock.calls[0][0];
    expect(filter.$and[0]).toEqual({ groupId: GROUP, startsAt: { $gte: new Date('2026-12-01T00:00:00Z'), $lt: new Date('2027-01-01T00:00:00Z') } });
    expect(filter.$and[1]).toEqual({ organizationId: new Types.ObjectId(ORG) });
  });

  it.each([Roles.MANAGER, Roles.ACCOUNTANT, Roles.STUDENT, Roles.PARENT, Roles.HR])('forbids %s, for both groupings, before reading any session', async (role) => {
    const { service, sessionModel } = setup();
    await expect(service.report(actorOf(role), { groupBy: 'student' }, NOW)).rejects.toThrow(forbidden);
    await expect(service.report(actorOf(role), { groupBy: 'instructor' }, NOW)).rejects.toThrow(forbidden);
    expect(sessionModel.find).not.toHaveBeenCalled();
  });

  it('limits a supervisor to the groups they supervise, and an empty list never widens it', async () => {
    const { service, sessionModel, groupModel } = setup();
    groupModel.find.mockReturnValueOnce(mockQuery([{ _id: GROUP }]));
    await service.report(actorOf(Roles.SUPERVISOR, String(SUPERVISOR)), { groupBy: 'instructor' }, NOW);
    expect(sessionModel.find.mock.calls[0][0].$and[1]).toEqual({ organizationId: new Types.ObjectId(ORG), $or: [{ groupId: { $in: [GROUP] } }] });

    const none = setup();
    none.groupModel.find.mockReturnValueOnce(mockQuery([]));
    await none.service.report(actorOf(Roles.SUPERVISOR, String(SUPERVISOR)), { groupBy: 'student' }, NOW);
    expect(none.sessionModel.find.mock.calls[0][0].$and[1].$or).toEqual([{ groupId: { $in: [] } }]);
  });

  it('limits an instructor to their own sessions, students only, never a table of colleagues', async () => {
    const { service, sessionModel } = setup();
    await service.report(actorOf(Roles.INSTRUCTOR, String(TEACHER)), { groupBy: 'student', teacherId: String(id(77)) }, NOW);
    expect(sessionModel.find.mock.calls[0][0].$and[1]).toEqual({ organizationId: new Types.ObjectId(ORG), teacherId: TEACHER });
    await expect(service.report(actorOf(Roles.INSTRUCTOR, String(TEACHER)), { groupBy: 'instructor' }, NOW)).rejects.toThrow(forbidden);
  });
});

describe('AttendanceReportService results', () => {
  it('names the students and totals them', async () => {
    const { service } = setup();
    const report = await service.report(actorOf(Roles.ADMIN), { groupBy: 'student' }, NOW);
    expect(report).toMatchObject({
      groupBy: 'student',
      truncated: false,
      rows: [{ id: String(A), name: 'Amal K', sessions: 1, present: 1, rate: 1 }],
      totals: { sessions: 1, present: 1, rate: 1 },
    });
  });

  it('names the instructors and flags a held session with no instructor mark', async () => {
    const { service } = setup([sessionRow({ teacherAttendance: null })]);
    const report = await service.report(actorOf(Roles.ADMIN), { groupBy: 'instructor' }, NOW);
    expect(report.rows).toEqual([expect.objectContaining({ id: String(TEACHER), name: 'Tariq M', notRecorded: 1, sessions: 1, rate: 0 })]);
  });

  it('reads past the 500 sessions a list shows, and flags a range that is too big instead of cutting it silently', async () => {
    const many = Array.from({ length: REPORT_SESSION_CAP + 1 }, (_, i) => sessionRow({ _id: new Types.ObjectId(), sequence: i }));
    const { service, sessionModel } = setup(many);
    const report = await service.report(actorOf(Roles.ADMIN), { groupBy: 'instructor' }, NOW);
    expect(sessionModel.find.mock.results[0].value.limit).toHaveBeenCalledWith(REPORT_SESSION_CAP + 1);
    expect(report.truncated).toBe(true);
    expect(report.totals.sessions).toBe(REPORT_SESSION_CAP);
  });
});
