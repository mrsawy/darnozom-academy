import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AcademicsErrors, GroupPaymentStatus, GroupStatus, ParentErrors, Roles } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { computeReadiness } from '../domain/readiness';
import { GroupService } from './group.service';

const ORG = '64b0000000000000000000bb';
const staff: AcademicsActor = { _id: '64b0000000000000000000aa', organizationId: ORG, roleName: Roles.COORDINATOR, additionalRoles: [] };
const teacher: AcademicsActor = { _id: '64b0000000000000000000a1', organizationId: ORG, roleName: Roles.INSTRUCTOR, additionalRoles: [] };
const parent: AcademicsActor = { _id: '64b0000000000000000000a2', organizationId: ORG, roleName: Roles.PARENT, additionalRoles: [] };
const contentOfficer: AcademicsActor = { _id: '64b0000000000000000000a3', organizationId: ORG, roleName: Roles.CONTENT_OFFICER, additionalRoles: [] };
const groupId = new Types.ObjectId('64b000000000000000000011');
const programId = new Types.ObjectId('64b000000000000000000022');
const startDate = new Date('2026-12-15');
const levelId = new Types.ObjectId('64b000000000000000000033');
const courseId = new Types.ObjectId('64b000000000000000000044');

const baseGroup = (over: Record<string, unknown> = {}) => ({
  _id: groupId,
  organizationId: new Types.ObjectId(ORG),
  name: 'G',
  status: GroupStatus.FORMING,
  teacherId: null,
  students: [],
  contentSent: { done: false },
  meetingLink: null,
  schedule: [{ dayOfWeek: 1, startTime: '10:00', durationMinutes: 60 }],
  timezone: 'UTC',
  ...over,
});

const validDto = {
  programId: String(programId),
  levelId: '64b000000000000000000033',
  startDate: '2026-12-15',
  name: ' Group A ',
  schedule: [{ dayOfWeek: 1, startTime: '17:00', durationMinutes: 60 }],
  timezone: 'Asia/Riyadh',
  totalSessions: 12,
};

function setup() {
  const groupModel = { find: jest.fn(), findOne: jest.fn(), create: jest.fn(), updateOne: jest.fn() };
  const programModel = { exists: jest.fn(() => mockQuery({ _id: programId })) };
  const levelModel = { exists: jest.fn(() => mockQuery({ _id: levelId })) };
  const userModel = { findOne: jest.fn(), find: jest.fn() };
  const state = {
    toView: jest.fn(async (g) => ({ ...g, readiness: computeReadiness(g) })),
    withDerivedPaymentStatus: jest.fn(async (g) => g),
    loadInOrg: jest.fn(),
    loadForWrite: jest.fn(),
    syncReadiness: jest.fn(async (id) => ({ _id: id, synced: true })),
    startDateChanged: jest.fn(async () => true),
  };
  const parentService = { validateParentChildLink: jest.fn() };
  const groupTeacher = { assertScheduleChangeFits: jest.fn().mockResolvedValue(undefined as never) };
  const taskClosing = { closeDoneItems: jest.fn(async () => 0), closeAll: jest.fn(async () => 0) };
  const sessionSchedule = { regenerateUpcoming: jest.fn(async () => ({ removed: 0, created: 0 })) };
  const curriculum = {
    initial: jest.fn(async (_actor: unknown, _program: unknown, _level: unknown, _input: unknown, total: number | null) => ({
      courses: [{ courseId, order: 1, sessionCount: total ?? 0 }],
      totalSessions: total ?? null,
    })),
    courseNames: jest.fn(async () => ({})),
    rescale: jest.fn((_courses: unknown, total: number) => [{ courseId, order: 1, sessionCount: total }]),
  };
  const service = new GroupService(
    groupModel as never,
    programModel as never,
    levelModel as never,
    userModel as never,
    state as never,
    parentService as never,
    groupTeacher as never,
    taskClosing as never,
    sessionSchedule as never,
    curriculum as never
  );
  return { service, groupModel, programModel, levelModel, userModel, state, parentService, groupTeacher, sessionSchedule, curriculum };
}

describe('GroupService', () => {
  describe('create', () => {
    it('404s when the program or the level is not in the organization', async () => {
      const { service, programModel, levelModel, groupModel } = setup();
      programModel.exists.mockReturnValueOnce(mockQuery(null));
      await expect(service.create(staff, validDto)).rejects.toThrow(new NotFoundException(AcademicsErrors.PROGRAM_NOT_FOUND));
      levelModel.exists.mockReturnValueOnce(mockQuery(null));
      await expect(service.create(staff, validDto)).rejects.toThrow(new NotFoundException(AcademicsErrors.LEVEL_NOT_FOUND));
      expect(groupModel.create).not.toHaveBeenCalled();
    });

    it('rejects an invalid schedule and max below min', async () => {
      const { service, groupModel } = setup();
      const overlapping = [
        { dayOfWeek: 1, startTime: '17:00', durationMinutes: 60 },
        { dayOfWeek: 1, startTime: '17:30', durationMinutes: 60 },
      ];
      await expect(service.create(staff, { ...validDto, schedule: overlapping })).rejects.toThrow(
        new BadRequestException(AcademicsErrors.INVALID_SCHEDULE)
      );
      expect(groupModel.create).not.toHaveBeenCalled();
    });

    it('requires a start date unless the group comes from a timetable import', async () => {
      const { service, groupModel } = setup();
      await expect(service.create(staff, { ...validDto, startDate: undefined })).rejects.toThrow(
        new BadRequestException(AcademicsErrors.GROUP_START_DATE_REQUIRED)
      );
      expect(groupModel.create).not.toHaveBeenCalled();
    });

    it('stores program, level and the curriculum built from them, and returns readiness', async () => {
      const { service, groupModel, curriculum } = setup();
      groupModel.create.mockImplementation(async (doc) => ({
        toObject: () => ({ ...doc, _id: groupId, students: [], contentSent: { done: false }, status: GroupStatus.FORMING }),
      }));

      const view = await service.create(staff, { ...validDto, courses: [{ courseId: String(courseId) }] });

      const [, program, level, input, total] = curriculum.initial.mock.calls[0];
      expect(String(program)).toBe(String(programId));
      expect(String(level)).toBe(String(levelId));
      expect(input).toEqual([{ courseId: String(courseId) }]);
      expect(total).toBe(12);
      const created = groupModel.create.mock.calls[0][0];
      expect(String(created.programId)).toBe(String(programId));
      expect(String(created.levelId)).toBe(String(levelId));
      expect(created.courses).toEqual([{ courseId, order: 1, sessionCount: 12 }]);
      expect(created.totalSessions).toBe(12);
      expect(created.name).toBe('Group A');
      expect(created.startDate).toEqual(startDate);
      expect(view.readiness.ready).toBe(false);
    });
  });

  describe('read scoping', () => {
    it('forces teachers to their own groups even if another teacherId is requested', async () => {
      const { service, groupModel } = setup();
      groupModel.find.mockReturnValue(mockQuery([]));
      await service.findAll(teacher, { teacherId: '64b0000000000000000000ff' });
      expect(String(groupModel.find.mock.calls[0][0].teacherId)).toBe(teacher._id);
    });

    it('parent filtering by a child that is not theirs is rejected', async () => {
      const { service, parentService, groupModel } = setup();
      parentService.validateParentChildLink.mockRejectedValue(new ForbiddenException(ParentErrors.CHILD_NOT_LINKED));
      await expect(service.findAll(parent, { childId: '64b0000000000000000000c9' })).rejects.toThrow(
        new ForbiddenException(ParentErrors.CHILD_NOT_LINKED)
      );
      expect(groupModel.find).not.toHaveBeenCalled();
    });

    it('limits parents without a childId to their children', async () => {
      const { service, userModel, groupModel } = setup();
      const childIds = [new Types.ObjectId()];
      userModel.findOne.mockReturnValue(mockQuery({ childUsersIds: childIds }));
      groupModel.find.mockReturnValue(mockQuery([]));
      await service.findAll(parent, {});
      expect(groupModel.find.mock.calls[0][0]['students.studentId']).toEqual({ $in: childIds });
    });

    it('parents only see their own children entries and no status history', async () => {
      const { service, userModel, groupModel } = setup();
      const child = new Types.ObjectId();
      userModel.findOne.mockReturnValue(mockQuery({ childUsersIds: [child] }));
      groupModel.find.mockReturnValue(
        mockQuery([
          baseGroup({
            students: [
              { studentId: child, paymentStatus: GroupPaymentStatus.PAID },
              { studentId: new Types.ObjectId(), paymentStatus: GroupPaymentStatus.UNPAID },
            ],
            statusHistory: [{ to: GroupStatus.FORMING }],
          }),
        ])
      );
      const [view] = await service.findAll(parent, {});
      expect(view.students).toHaveLength(1);
      expect(String(view.students[0].studentId)).toBe(String(child));
      expect(view.statusHistory).toEqual([]);
    });

    it('returns display names for the teacher and visible students', async () => {
      const { service, groupModel, userModel } = setup();
      const teacherId = new Types.ObjectId();
      const studentId = new Types.ObjectId();
      groupModel.findOne.mockReturnValue(mockQuery(baseGroup({ teacherId, students: [{ studentId, paymentStatus: GroupPaymentStatus.UNPAID }] })));
      userModel.find.mockReturnValue(
        mockQuery([
          { _id: teacherId, firstName: 'Amina', lastName: 'K' },
          { _id: studentId, firstName: 'Sara' },
        ])
      );
      const view = await service.findOne(staff, String(groupId));
      expect(view.people).toEqual({ [String(teacherId)]: 'Amina K', [String(studentId)]: 'Sara' });
    });

    it('returns nothing for roles without group scope', async () => {
      const { service, groupModel } = setup();
      await expect(service.findAll(contentOfficer, {})).resolves.toEqual([]);
      expect(groupModel.find).not.toHaveBeenCalled();
    });

    it('404s a group of another organization for staff', async () => {
      const { service, groupModel } = setup();
      groupModel.findOne.mockReturnValue(mockQuery(null));
      await expect(service.findOne(staff, String(groupId))).rejects.toThrow(new NotFoundException(AcademicsErrors.GROUP_NOT_FOUND));
      expect(String(groupModel.findOne.mock.calls[0][0].organizationId)).toBe(ORG);
    });
  });

  describe('status', () => {
    it('refuses READY_TO_START while readiness items are missing', async () => {
      const { service, state, groupModel } = setup();
      state.loadInOrg.mockResolvedValue(baseGroup());
      await expect(service.markReady(staff, String(groupId))).rejects.toThrow(new ConflictException(AcademicsErrors.GROUP_NOT_READY));
      expect(groupModel.updateOne).not.toHaveBeenCalled();
    });

    it('moves a ready group to READY_TO_START with history', async () => {
      const { service, state, groupModel } = setup();
      state.loadInOrg.mockResolvedValue(
        baseGroup({
          teacherId: new Types.ObjectId(),
          students: [{ studentId: new Types.ObjectId(), paymentStatus: GroupPaymentStatus.PAID }],
          contentSent: { done: true },
          meetingLink: 'https://m.example/x',
        })
      );
      groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
      await service.markReady(staff, String(groupId));
      const [filter, update] = groupModel.updateOne.mock.calls[0];
      expect(filter).toEqual({ _id: groupId, status: GroupStatus.FORMING });
      expect(update.$set).toEqual({ status: GroupStatus.READY_TO_START });
      expect(update.$push.statusHistory).toMatchObject({ from: GroupStatus.FORMING, to: GroupStatus.READY_TO_START });
    });

    it('requires a reason to cancel', async () => {
      const { service, state } = setup();
      state.loadInOrg.mockResolvedValue(baseGroup());
      await expect(service.cancel(staff, String(groupId), '  ')).rejects.toThrow(new BadRequestException(AcademicsErrors.CANCEL_REASON_REQUIRED));
    });

    it('cancels with the reason in history', async () => {
      const { service, state, groupModel } = setup();
      state.loadInOrg.mockResolvedValue(baseGroup());
      groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
      await service.cancel(staff, String(groupId), ' no teacher ');
      expect(groupModel.updateOne.mock.calls[0][1].$push.statusHistory).toMatchObject({ to: GroupStatus.CANCELLED, reason: 'no teacher' });
    });
  });

  describe('update and delete', () => {
    it('re-checks teacher fit when the schedule or timezone changes', async () => {
      const { service, state, groupModel, groupTeacher } = setup();
      const group = baseGroup({ teacherId: new Types.ObjectId() });
      state.loadForWrite.mockResolvedValue(group);
      groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
      await service.update(staff, String(groupId), { timezone: 'Asia/Riyadh' });
      expect(groupTeacher.assertScheduleChangeFits).toHaveBeenCalledWith(staff, group, { schedule: group.schedule, timezone: 'Asia/Riyadh' });
    });

    it('does not re-check teacher fit for unrelated edits', async () => {
      const { service, state, groupModel, groupTeacher } = setup();
      state.loadForWrite.mockResolvedValue(baseGroup());
      groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
      await service.update(staff, String(groupId), { meetingLink: 'https://m.example/x' });
      expect(groupTeacher.assertScheduleChangeFits).not.toHaveBeenCalled();
      expect(state.syncReadiness).toHaveBeenCalledWith(groupId);
    });

    it('moves a group to another program and level without touching its courses', async () => {
      const { service, state, groupModel, programModel } = setup();
      state.loadForWrite.mockResolvedValue(baseGroup());
      groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
      const newProgram = new Types.ObjectId();
      const newLevel = new Types.ObjectId();
      await service.update(staff, String(groupId), { programId: String(newProgram), levelId: String(newLevel) });
      const set = groupModel.updateOne.mock.calls[0][1].$set;
      expect(String(set.programId)).toBe(String(newProgram));
      expect(String(set.levelId)).toBe(String(newLevel));
      expect(set.courses).toBeUndefined();
      expect(programModel.exists).toHaveBeenCalled();
    });

    it('rejects a program that is not in the organization', async () => {
      const { service, state, groupModel, programModel } = setup();
      state.loadForWrite.mockResolvedValue(baseGroup());
      programModel.exists.mockReturnValue(mockQuery(null));
      await expect(service.update(staff, String(groupId), { programId: String(new Types.ObjectId()) })).rejects.toThrow(
        new NotFoundException(AcademicsErrors.PROGRAM_NOT_FOUND)
      );
      expect(groupModel.updateOne).not.toHaveBeenCalled();
    });

    it('only deletes forming or cancelled groups', async () => {
      const { service, state, groupModel } = setup();
      state.loadInOrg.mockResolvedValue(baseGroup({ status: GroupStatus.READY_TO_START }));
      await expect(service.remove(staff, String(groupId))).rejects.toThrow(new ConflictException(AcademicsErrors.GROUP_DELETE_NOT_ALLOWED));
      expect(groupModel.updateOne).not.toHaveBeenCalled();
    });
  });

  it('records who marked content as sent and re-evaluates readiness', async () => {
    const { service, state, groupModel } = setup();
    state.loadForWrite.mockResolvedValue(baseGroup());
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.setContentSent(staff, String(groupId), true);
    const set = groupModel.updateOne.mock.calls[0][1].$set.contentSent;
    expect(set.done).toBe(true);
    expect(String(set.by)).toBe(staff._id);
    expect(state.syncReadiness).toHaveBeenCalledWith(groupId);
  });
});

describe('GroupService totalSessions and running locks', () => {
  it('create stores totalSessions', async () => {
    const { service, groupModel } = setup();
    groupModel.create.mockResolvedValue({ toObject: () => baseGroup({ totalSessions: 12 }) });
    await service.create(staff, validDto);
    expect(groupModel.create).toHaveBeenCalledWith(expect.objectContaining({ totalSessions: 12 }));
  });

  it('records content as sent by the importer when creating an opted-in group', async () => {
    const { service, groupModel } = setup();
    groupModel.create.mockResolvedValue({ toObject: () => baseGroup() });

    await service.createDocument(staff, validDto, undefined, { studentIds: [], contentSent: true });
    expect(groupModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        contentSent: { done: true, by: new Types.ObjectId(staff._id), at: expect.any(Date) },
      })
    );
  });

  // eslint-disable-next-line unicorn/consistent-function-scoping -- builder local to this describe
  const running = (over = {}) =>
    baseGroup({
      status: GroupStatus.RUNNING,
      totalSessions: 12,
      timezone: 'UTC',
      schedule: [{ dayOfWeek: 1, startTime: '10:00', durationMinutes: 60 }],
      ...over,
    });

  it('update rejects a totalSessions change while RUNNING', async () => {
    const { service, state, groupModel } = setup();
    state.loadForWrite.mockResolvedValue(running());
    await expect(service.update(staff, String(groupId), { totalSessions: 20 })).rejects.toThrow(
      new ConflictException(AcademicsErrors.GROUP_RUNNING_SCHEDULE_LOCKED)
    );
    expect(groupModel.updateOne).not.toHaveBeenCalled();
  });

  it('update lets a RUNNING group change its weekly schedule and re-plans the upcoming sessions', async () => {
    const { service, state, groupModel, groupTeacher, sessionSchedule } = setup();
    const group = running();
    state.loadForWrite.mockResolvedValue(group);
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    const schedule = [{ dayOfWeek: 2, startTime: '18:00', durationMinutes: 45 }];
    await service.update(staff, String(groupId), { schedule });
    expect(groupTeacher.assertScheduleChangeFits).toHaveBeenCalled();
    // The curriculum goes along so the re-planned sessions get their courses.
    expect(sessionSchedule.regenerateUpcoming).toHaveBeenCalledWith({ ...group, courses: [] }, { schedule, timezone: 'UTC' });
  });

  it('update splits a new total across the group courses in proportion', async () => {
    const { service, state, groupModel, curriculum } = setup();
    const courses = [{ courseId, order: 1, sessionCount: 10 }];
    state.loadForWrite.mockResolvedValue(baseGroup({ totalSessions: 10, courses }));
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.update(staff, String(groupId), { totalSessions: 14 });
    expect(curriculum.rescale).toHaveBeenCalledWith(courses, 14);
    expect(groupModel.updateOne.mock.calls[0][1].$set).toMatchObject({ totalSessions: 14, courses: [{ courseId, order: 1, sessionCount: 14 }] });
  });

  it('update lets a RUNNING group change its time zone', async () => {
    const { service, state, groupModel, sessionSchedule } = setup();
    state.loadForWrite.mockResolvedValue(running());
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.update(staff, String(groupId), { timezone: 'Asia/Riyadh' });
    expect(sessionSchedule.regenerateUpcoming).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ timezone: 'Asia/Riyadh' }));
  });

  it('update does not re-plan sessions when a RUNNING group is edited without a schedule change', async () => {
    const { service, state, groupModel, sessionSchedule } = setup();
    state.loadForWrite.mockResolvedValue(running());
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.update(staff, String(groupId), { meetingLink: 'https://meet.example.com/x' });
    expect(sessionSchedule.regenerateUpcoming).not.toHaveBeenCalled();
  });

  it('update accepts the unchanged schedule re-posted with another field and skips the teacher-fit re-check', async () => {
    const { service, state, groupModel, groupTeacher } = setup();
    state.loadForWrite.mockResolvedValue(running());
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.update(staff, String(groupId), {
      meetingLink: 'https://meet.example.com/x',
      timezone: 'UTC',
      schedule: [{ dayOfWeek: 1, startTime: '10:00', durationMinutes: 60 }],
      totalSessions: 12,
    });
    expect(groupModel.updateOne).toHaveBeenCalled();
    expect(groupTeacher.assertScheduleChangeFits).not.toHaveBeenCalled();
  });
});

describe('GroupService own start date', () => {
  it('create keeps the given group start date', async () => {
    const { service, groupModel } = setup();
    groupModel.create.mockResolvedValue({ toObject: () => baseGroup() });
    await service.create(staff, { ...validDto, startDate: '2026-11-03' });
    expect(groupModel.create).toHaveBeenCalledWith(expect.objectContaining({ startDate: new Date('2026-11-03') }));
  });

  it('update changes the start date and re-checks the teacher fit against it', async () => {
    const { service, state, groupModel, groupTeacher } = setup();
    state.loadForWrite.mockResolvedValue(baseGroup());
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.update(staff, String(groupId), { startDate: '2026-11-03' });
    expect(groupTeacher.assertScheduleChangeFits).toHaveBeenCalledWith(
      staff,
      expect.anything(),
      expect.objectContaining({ startDate: new Date('2026-11-03') })
    );
    const [, update] = groupModel.updateOne.mock.calls[0];
    expect(update.$set.startDate).toEqual(new Date('2026-11-03'));
  });

  it('update refuses a real start date change while RUNNING', async () => {
    const { service, state, groupModel } = setup();
    state.loadForWrite.mockResolvedValue(baseGroup({ status: GroupStatus.RUNNING, totalSessions: 12 }));
    await expect(service.update(staff, String(groupId), { startDate: '2026-11-03' })).rejects.toThrow(
      new ConflictException(AcademicsErrors.GROUP_RUNNING_SCHEDULE_LOCKED)
    );
    expect(groupModel.updateOne).not.toHaveBeenCalled();
  });

  it('update does not touch the stored start date when it resolves to the same date', async () => {
    const { service, state, groupModel, groupTeacher } = setup();
    state.loadForWrite.mockResolvedValue(baseGroup({ status: GroupStatus.RUNNING, totalSessions: 12 }));
    state.startDateChanged.mockResolvedValue(false);
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.update(staff, String(groupId), { name: 'Renamed', startDate: '2026-10-20' });
    const [, update] = groupModel.updateOne.mock.calls[0];
    expect(update.$set).not.toHaveProperty('startDate');
    expect(groupTeacher.assertScheduleChangeFits).not.toHaveBeenCalled();
  });
});
