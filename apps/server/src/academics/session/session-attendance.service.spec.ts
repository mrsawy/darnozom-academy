import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AcademicsErrors, AttendanceLogTarget, AttendanceSource, AttendanceStatus, Roles, SessionStatus } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { SessionAttendanceService } from './session-attendance.service';

const ORG = '64b0000000000000000000bb';
const id = (n: number) => new Types.ObjectId(`64b0000000000000000000${String(n).padStart(2, '0')}`);
const TEACHER = id(1);
const A = id(2);
const B = id(3);
const WITHDRAWN = id(4);
const SUPERVISOR = id(5);
const SESSION = id(11);
const GROUP = id(10);
const START = new Date('2026-10-12T14:00:00Z');
const during = new Date('2026-10-12T14:10:00Z');
const muchLater = new Date('2026-11-30T09:00:00Z');

const actorOf = (roleName: Roles, _id = String(id(90))): AcademicsActor => ({ _id, organizationId: ORG, roleName, additionalRoles: [] });
const teacher = actorOf(Roles.INSTRUCTOR, String(TEACHER));
const admin = actorOf(Roles.ADMIN);
const groupSupervisor = actorOf(Roles.SUPERVISOR, String(SUPERVISOR));
const manager = actorOf(Roles.MANAGER);

const sessionDoc = (over: Record<string, unknown> = {}) => ({
  _id: SESSION,
  groupId: GROUP,
  teacherId: TEACHER,
  startsAt: START,
  endsAt: new Date('2026-10-12T15:00:00Z'),
  status: SessionStatus.SCHEDULED,
  teacherAttendance: AttendanceStatus.PRESENT as AttendanceStatus | null,
  attendance: [] as unknown[],
  ...over,
});

function setup(session = sessionDoc()) {
  const sessionModel = { updateOne: jest.fn().mockReturnValue(mockQuery({ matchedCount: 1, modifiedCount: 1 })) };
  const state = {
    loadInOrg: jest.fn().mockResolvedValue(session),
    activeStudentIds: jest.fn().mockResolvedValue([String(A), String(B)]), // WITHDRAWN student is not listed
    supervisorIdOf: jest.fn().mockResolvedValue(String(SUPERVISOR)),
    reload: jest.fn().mockResolvedValue({ reloaded: true }),
  };
  return { service: new SessionAttendanceService(sessionModel as never, state as never), sessionModel, state };
}

const entry = (studentId: Types.ObjectId, status = AttendanceStatus.PRESENT, note?: string) => ({
  studentId: String(studentId),
  status,
  ...(note ? { note } : {}),
});

describe('SessionAttendanceService.markStudents', () => {
  it('records the rows with MANUAL source and writes one history entry per change', async () => {
    const { service, sessionModel } = setup();
    await service.markStudents(teacher, String(SESSION), [entry(A), entry(B, AttendanceStatus.LATE, ' bus ')], during);
    const [filter, update] = sessionModel.updateOne.mock.calls[0];
    expect(filter).toEqual({ _id: SESSION, status: { $ne: SessionStatus.CANCELLED } });
    expect(update.$set.attendance).toEqual([
      { studentId: A, status: AttendanceStatus.PRESENT, markedBy: TEACHER, markedAt: during, source: AttendanceSource.MANUAL },
      { studentId: B, status: AttendanceStatus.LATE, note: 'bus', markedBy: TEACHER, markedAt: during, source: AttendanceSource.MANUAL },
    ]);
    expect(update.$push.attendanceLog.$each).toEqual([
      { at: during, by: TEACHER, target: AttendanceLogTarget.STUDENT, userId: A, from: null, to: AttendanceStatus.PRESENT, source: AttendanceSource.MANUAL },
      { at: during, by: TEACHER, target: AttendanceLogTarget.STUDENT, userId: B, from: null, to: AttendanceStatus.LATE, source: AttendanceSource.MANUAL, note: 'bus' },
    ]);
  });

  it('never marks the instructor present on their own (the old shortcut is gone)', async () => {
    const { service, sessionModel } = setup();
    await service.markStudents(teacher, String(SESSION), [entry(A)], during);
    expect(sessionModel.updateOne.mock.calls[0][1].$set.teacherAttendance).toBeUndefined();
  });

  it('keeps rows for students not in this request and replaces re-marked ones, logging the from-status', async () => {
    const existing = [
      { studentId: A, status: AttendanceStatus.ABSENT, markedBy: TEACHER, markedAt: START },
      { studentId: B, status: AttendanceStatus.PRESENT, markedBy: TEACHER, markedAt: START },
    ];
    const { service, sessionModel } = setup(sessionDoc({ attendance: existing }));
    await service.markStudents(teacher, String(SESSION), [entry(A, AttendanceStatus.EXCUSED)], during);
    const update = sessionModel.updateOne.mock.calls[0][1];
    expect(update.$set.attendance).toHaveLength(2);
    expect(update.$set.attendance.find((r: { studentId: Types.ObjectId }) => String(r.studentId) === String(B)).status).toBe(AttendanceStatus.PRESENT);
    expect(update.$set.attendance.find((r: { studentId: Types.ObjectId }) => String(r.studentId) === String(A)).status).toBe(AttendanceStatus.EXCUSED);
    expect(update.$push.attendanceLog.$each).toEqual([
      expect.objectContaining({ userId: A, from: AttendanceStatus.ABSENT, to: AttendanceStatus.EXCUSED }),
    ]);
  });

  it('writes no history when nothing changed', async () => {
    const existing = [{ studentId: A, status: AttendanceStatus.PRESENT, markedBy: TEACHER, markedAt: START }];
    const { service, sessionModel } = setup(sessionDoc({ attendance: existing }));
    await service.markStudents(teacher, String(SESSION), [entry(A)], during);
    expect(sessionModel.updateOne.mock.calls[0][1].$push).toBeUndefined();
  });

  describe('who may edit', () => {
    it.each([
      ['an admin', admin],
      ['the group supervisor', groupSupervisor],
    ])('lets %s edit even when the instructor never attended', async (_name, who) => {
      const { service, sessionModel } = setup(sessionDoc({ teacherAttendance: null }));
      await service.markStudents(who, String(SESSION), [entry(A)], during);
      expect(sessionModel.updateOne).toHaveBeenCalled();
    });

    it.each([null, AttendanceStatus.ABSENT, AttendanceStatus.EXCUSED])('rejects the instructor while their own attendance is %s', async (status) => {
      const { service, sessionModel } = setup(sessionDoc({ teacherAttendance: status }));
      await expect(service.markStudents(teacher, String(SESSION), [entry(A)], during)).rejects.toThrow(
        new ConflictException(AcademicsErrors.INSTRUCTOR_NOT_ATTENDED)
      );
      expect(sessionModel.updateOne).not.toHaveBeenCalled();
    });

    it('lets the instructor edit once present or late', async () => {
      const late = setup(sessionDoc({ teacherAttendance: AttendanceStatus.LATE }));
      await late.service.markStudents(teacher, String(SESSION), [entry(A)], during);
      expect(late.sessionModel.updateOne).toHaveBeenCalled();
    });

    it('rejects a supervisor of another group, another instructor, a manager and an accountant', async () => {
      const { service, sessionModel } = setup();
      for (const who of [actorOf(Roles.SUPERVISOR, String(id(77))), actorOf(Roles.INSTRUCTOR), manager, actorOf(Roles.ACCOUNTANT)]) {
        await expect(service.markStudents(who, String(SESSION), [entry(A)], during)).rejects.toThrow(
          new ForbiddenException(AcademicsErrors.ATTENDANCE_NOT_ALLOWED)
        );
      }
      expect(sessionModel.updateOne).not.toHaveBeenCalled();
    });
  });

  describe('timing', () => {
    it('is closed before the 60-minute window and for cancelled sessions', async () => {
      const early = setup();
      await expect(early.service.markStudents(teacher, String(SESSION), [entry(A)], new Date('2026-10-12T12:59:00Z'))).rejects.toThrow(
        new ConflictException(AcademicsErrors.ATTENDANCE_NOT_OPEN)
      );
      const cancelled = setup(sessionDoc({ status: SessionStatus.CANCELLED }));
      await expect(cancelled.service.markStudents(admin, String(SESSION), [entry(A)], during)).rejects.toThrow(
        new ConflictException(AcademicsErrors.ATTENDANCE_CLOSED)
      );
    });

    it('stays editable after the report is submitted, weeks later, for every allowed role', async () => {
      for (const who of [admin, groupSupervisor, teacher]) {
        const { service, sessionModel } = setup(sessionDoc({ status: SessionStatus.COMPLETED }));
        await service.markStudents(who, String(SESSION), [entry(A, AttendanceStatus.EXCUSED)], muchLater);
        expect(sessionModel.updateOne).toHaveBeenCalled();
      }
    });
  });

  it('ignores withdrawn students: they and strangers cannot be marked, nor can a student appear twice', async () => {
    const { service, sessionModel } = setup();
    await expect(service.markStudents(teacher, String(SESSION), [entry(WITHDRAWN)], during)).rejects.toThrow(
      new BadRequestException(AcademicsErrors.ATTENDANCE_STUDENT_INVALID)
    );
    await expect(service.markStudents(teacher, String(SESSION), [entry(id(99))], during)).rejects.toThrow(BadRequestException);
    await expect(service.markStudents(teacher, String(SESSION), [entry(A), entry(A, AttendanceStatus.LATE)], during)).rejects.toThrow(
      BadRequestException
    );
    expect(sessionModel.updateOne).not.toHaveBeenCalled();
  });

  it('closes the race with a cancellation: the guarded update matching nothing is ATTENDANCE_CLOSED', async () => {
    const { service, sessionModel } = setup();
    sessionModel.updateOne.mockReturnValue(mockQuery({ matchedCount: 0, modifiedCount: 0 }));
    await expect(service.markStudents(teacher, String(SESSION), [entry(A)], during)).rejects.toThrow(
      new ConflictException(AcademicsErrors.ATTENDANCE_CLOSED)
    );
  });
});

describe('SessionAttendanceService.markTeacher', () => {
  it.each([
    ['an admin', admin],
    ['the group supervisor', groupSupervisor],
  ])("lets %s set the instructor's attendance, also after the report, and logs it", async (_name, who) => {
    const { service, sessionModel } = setup(sessionDoc({ status: SessionStatus.COMPLETED, teacherAttendance: null }));
    await service.markTeacher(who, String(SESSION), AttendanceStatus.ABSENT, muchLater);
    const [, update] = sessionModel.updateOne.mock.calls[0];
    expect(update.$set).toEqual({ teacherAttendance: AttendanceStatus.ABSENT });
    expect(update.$push.attendanceLog).toEqual({
      at: muchLater,
      by: new Types.ObjectId(who._id),
      target: AttendanceLogTarget.INSTRUCTOR,
      userId: TEACHER,
      from: null,
      to: AttendanceStatus.ABSENT,
      source: AttendanceSource.MANUAL,
    });
  });

  it('refuses the instructor editing their own attendance, with the self-edit error', async () => {
    const { service, sessionModel } = setup();
    await expect(service.markTeacher(teacher, String(SESSION), AttendanceStatus.PRESENT, during)).rejects.toThrow(
      new ForbiddenException(AcademicsErrors.ATTENDANCE_SELF_EDIT)
    );
    expect(sessionModel.updateOne).not.toHaveBeenCalled();
  });

  it('refuses an admin who teaches the session when they target themselves', async () => {
    const adminTeacher = actorOf(Roles.ADMIN, String(TEACHER));
    const { service } = setup();
    await expect(service.markTeacher(adminTeacher, String(SESSION), AttendanceStatus.PRESENT, during)).rejects.toThrow(
      new ForbiddenException(AcademicsErrors.ATTENDANCE_SELF_EDIT)
    );
  });

  it('refuses a supervisor of another group and a manager', async () => {
    const { service } = setup();
    await expect(service.markTeacher(actorOf(Roles.SUPERVISOR, String(id(77))), String(SESSION), AttendanceStatus.PRESENT, during)).rejects.toThrow(
      ForbiddenException
    );
    await expect(service.markTeacher(manager, String(SESSION), AttendanceStatus.PRESENT, during)).rejects.toThrow(ForbiddenException);
  });

  it('refuses a cancelled session', async () => {
    const { service, sessionModel } = setup(sessionDoc({ status: SessionStatus.CANCELLED }));
    await expect(service.markTeacher(admin, String(SESSION), AttendanceStatus.PRESENT, during)).rejects.toThrow(
      new ConflictException(AcademicsErrors.ATTENDANCE_CLOSED)
    );
    expect(sessionModel.updateOne).not.toHaveBeenCalled();
  });

  it('writes no history when the status is unchanged', async () => {
    const { service, sessionModel } = setup(sessionDoc({ teacherAttendance: AttendanceStatus.PRESENT }));
    await service.markTeacher(admin, String(SESSION), AttendanceStatus.PRESENT, during);
    expect(sessionModel.updateOne.mock.calls[0][1].$push).toBeUndefined();
  });
});
