import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AcademicsErrors, GroupStatus, Roles } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { GroupCurriculumService } from './group-curriculum.service';

const ORG = '64b0000000000000000000bb';
const staff: AcademicsActor = { _id: '64b0000000000000000000aa', organizationId: ORG, roleName: Roles.MANAGER, additionalRoles: [] };
const teacherId = '64b0000000000000000000a1';
const teacher: AcademicsActor = { _id: teacherId, organizationId: ORG, roleName: Roles.INSTRUCTOR, additionalRoles: [] };
const otherTeacher: AcademicsActor = { ...teacher, _id: '64b0000000000000000000a9' };
const groupId = new Types.ObjectId('64b000000000000000000011');
const programId = new Types.ObjectId('64b000000000000000000022');
const levelId = new Types.ObjectId('64b000000000000000000033');
const A = new Types.ObjectId('64b0000000000000000000c1');
const B = new Types.ObjectId('64b0000000000000000000c2');
const C = new Types.ObjectId('64b0000000000000000000c3');

const course = (id: Types.ObjectId, suggestedSessions: number | null) => ({
  _id: id,
  programId,
  levelId,
  name: String(id),
  order: 1,
  suggestedSessions,
});
const group = (over: Record<string, unknown> = {}) => ({
  _id: groupId,
  organizationId: new Types.ObjectId(ORG),
  status: GroupStatus.FORMING,
  teacherId: new Types.ObjectId(teacherId),
  schedule: [{ dayOfWeek: 1, startTime: '10:00', durationMinutes: 60 }],
  timezone: 'UTC',
  totalSessions: 20,
  courses: [],
  ...over,
});

function setup() {
  const groupModel = { updateOne: jest.fn(() => mockQuery({ modifiedCount: 1 })) as jest.Mock };
  const courses = {
    forProgramLevel: jest.fn(async () => [course(A, 10), course(B, 6), course(C, 4)]),
    findMany: jest.fn(async (_actor: unknown, ids: string[]) => ids.map((id) => course(new Types.ObjectId(id), 5))),
  };
  const state = { loadForWrite: jest.fn(async () => group()), syncReadiness: jest.fn(async (id) => ({ _id: id })) };
  const schedule = {
    regenerateUpcoming: jest.fn(async () => ({ removed: 0, created: 0 })),
    redistributeCourses: jest.fn(async () => 0),
    heldCountsByCourse: jest.fn(async () => new Map<string, number>()),
  };
  const service = new GroupCurriculumService(groupModel as never, courses as never, state as never, schedule as never);
  return { service, groupModel, courses, state, schedule };
}

describe('GroupCurriculumService.spreadAcrossCatalog', () => {
  it('shares the total evenly across every course of the program and level when none has a suggested count', async () => {
    const { service, courses } = setup();
    courses.forProgramLevel.mockResolvedValue([course(A, null), course(B, null)]);
    const result = await service.spreadAcrossCatalog(staff, { courses: [] }, programId, levelId, 4);
    expect(result.map((c) => [String(c.courseId), c.order, c.sessionCount])).toEqual([
      [String(A), 1, 2],
      [String(B), 2, 2],
    ]);
  });

  it('leaves out courses that get no session when there are fewer sessions than courses', async () => {
    const { service, courses } = setup();
    courses.forProgramLevel.mockResolvedValue([course(A, null), course(B, null), course(C, null)]);
    const result = await service.spreadAcrossCatalog(staff, { courses: [] }, programId, levelId, 2);
    expect(result.map((c) => c.sessionCount)).toEqual([1, 1]);
  });
});

describe('GroupCurriculumService.initial', () => {
  it('takes every course of the program and level and keeps their suggested counts', async () => {
    const { service } = setup();
    const result = await service.initial(staff, programId, levelId);
    expect(result.totalSessions).toBe(20);
    expect(result.courses.map((c) => [String(c.courseId), c.order, c.sessionCount])).toEqual([
      [String(A), 1, 10],
      [String(B), 2, 6],
      [String(C), 3, 4],
    ]);
  });

  it('splits an edited total in proportion to the suggested counts', async () => {
    const { service } = setup();
    const result = await service.initial(staff, programId, levelId, undefined, 30);
    expect(result.courses.map((c) => c.sessionCount)).toEqual([15, 9, 6]);
    expect(result.totalSessions).toBe(30);
  });

  it('uses picked courses in the order given, with their own counts when every one has a count', async () => {
    const { service, courses } = setup();
    const result = await service.initial(
      staff,
      programId,
      levelId,
      [
        { courseId: String(C), sessionCount: 2 },
        { courseId: String(A), sessionCount: 3 },
      ],
      99
    );
    expect(courses.forProgramLevel).not.toHaveBeenCalled();
    expect(result.courses.map((c) => [String(c.courseId), c.order, c.sessionCount])).toEqual([
      [String(C), 1, 2],
      [String(A), 2, 3],
    ]);
    expect(result.totalSessions).toBe(5);
  });

  it('keeps the given total when the program and level have no courses', async () => {
    const { service, courses } = setup();
    courses.forProgramLevel.mockResolvedValueOnce([]);
    await expect(service.initial(staff, programId, levelId, undefined, 12)).resolves.toEqual({ courses: [], totalSessions: 12 });
  });

  it('rejects the same course twice', async () => {
    const { service } = setup();
    await expect(service.initial(staff, programId, levelId, [{ courseId: String(A) }, { courseId: String(A) }], 10)).rejects.toThrow(
      new BadRequestException(AcademicsErrors.GROUP_COURSES_INVALID)
    );
  });
});

describe('GroupCurriculumService.setCourses', () => {
  it('stores the new order and counts as the total, without touching sessions before the start', async () => {
    const { service, groupModel, schedule } = setup();
    await service.setCourses(staff, String(groupId), [
      { courseId: String(B), sessionCount: 4 },
      { courseId: String(A), sessionCount: 8 },
    ]);
    const update = groupModel.updateOne.mock.calls[0][1].$set;
    expect(update.totalSessions).toBe(12);
    expect(update.courses.map((c: { courseId: Types.ObjectId; order: number }) => [String(c.courseId), c.order])).toEqual([
      [String(B), 1],
      [String(A), 2],
    ]);
    expect(schedule.regenerateUpcoming).not.toHaveBeenCalled();
    expect(schedule.redistributeCourses).not.toHaveBeenCalled();
  });

  it('refuses to drop or shrink a course that has already been taught', async () => {
    const { service, state, schedule } = setup();
    state.loadForWrite.mockResolvedValue(group({ status: GroupStatus.RUNNING, totalSessions: 10 }));
    schedule.heldCountsByCourse.mockResolvedValue(new Map([[String(A), 3]]));
    await expect(service.setCourses(staff, String(groupId), [{ courseId: String(B), sessionCount: 10 }])).rejects.toMatchObject({
      message: AcademicsErrors.GROUP_COURSE_ALREADY_TAUGHT,
    });
    await expect(
      service.setCourses(staff, String(groupId), [
        { courseId: String(A), sessionCount: 2 },
        { courseId: String(B), sessionCount: 8 },
      ])
    ).rejects.toMatchObject({ message: AcademicsErrors.GROUP_COURSE_ALREADY_TAUGHT });
    expect(schedule.redistributeCourses).not.toHaveBeenCalled();
  });

  it('redistributes a running group when only the order changes', async () => {
    const { service, state, schedule } = setup();
    state.loadForWrite.mockResolvedValueOnce(group({ status: GroupStatus.RUNNING, totalSessions: 10 }));
    await service.setCourses(staff, String(groupId), [
      { courseId: String(B), sessionCount: 5 },
      { courseId: String(A), sessionCount: 5 },
    ]);
    expect(schedule.regenerateUpcoming).not.toHaveBeenCalled();
    expect(schedule.redistributeCourses).toHaveBeenCalledWith(groupId, expect.any(Array));
  });

  it('re-plans upcoming sessions of a running group when the total changes', async () => {
    const { service, state, schedule } = setup();
    state.loadForWrite.mockResolvedValueOnce(group({ status: GroupStatus.RUNNING, totalSessions: 10 }));
    await service.setCourses(staff, String(groupId), [{ courseId: String(A), sessionCount: 14 }]);
    expect(schedule.regenerateUpcoming).toHaveBeenCalledWith(
      expect.objectContaining({ _id: groupId, totalSessions: 14, courses: [expect.objectContaining({ sessionCount: 14 })] }),
      { schedule: group().schedule, timezone: 'UTC' }
    );
  });

  it('keeps an imported session plan fixed before the group starts', async () => {
    const { service, state } = setup();
    state.loadForWrite.mockResolvedValueOnce(group({ totalSessions: 2, plannedSessions: [{}, {}] }));
    await expect(service.setCourses(staff, String(groupId), [{ courseId: String(A), sessionCount: 3 }])).rejects.toThrow(
      new ConflictException(AcademicsErrors.IMPORTED_SESSION_PLAN_LOCKED)
    );
  });

  it("lets the group's own teacher edit it, but not another teacher", async () => {
    const { service } = setup();
    await expect(service.setCourses(teacher, String(groupId), [{ courseId: String(A), sessionCount: 3 }])).resolves.toBeDefined();
    await expect(service.setCourses(otherTeacher, String(groupId), [{ courseId: String(A), sessionCount: 3 }])).rejects.toThrow(
      new ForbiddenException(AcademicsErrors.TEACHER_ACCESS_DENIED)
    );
  });
});
