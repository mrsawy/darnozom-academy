import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AcademicsErrors, Roles } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { SessionCourseService } from './session-course.service';

const ORG = '64b0000000000000000000bb';
const teacherId = '64b0000000000000000000a1';
const teacher: AcademicsActor = { _id: teacherId, organizationId: ORG, roleName: Roles.INSTRUCTOR, additionalRoles: [] };
const editor: AcademicsActor = { _id: '64b0000000000000000000a5', organizationId: ORG, roleName: Roles.ADMIN, additionalRoles: [] };
const stranger: AcademicsActor = { _id: '64b0000000000000000000a9', organizationId: ORG, roleName: Roles.INSTRUCTOR, additionalRoles: [] };
const sessionId = new Types.ObjectId('64b000000000000000000055');
const groupId = new Types.ObjectId('64b000000000000000000011');
const A = new Types.ObjectId('64b0000000000000000000c1');
const B = new Types.ObjectId('64b0000000000000000000c2');

function setup() {
  const sessionModel = { updateOne: jest.fn(() => mockQuery({ modifiedCount: 1 })) as jest.Mock };
  const groupModel = {
    findOne: jest.fn(() =>
      mockQuery({
        courses: [
          { courseId: B, order: 2, sessionCount: 1 },
          { courseId: A, order: 1, sessionCount: 1 },
        ],
      })
    ),
  };
  const state = {
    loadInOrg: jest.fn(async () => ({ _id: sessionId, groupId, teacherId: new Types.ObjectId(teacherId), status: 'SCHEDULED' })),
    reload: jest.fn(async (id) => ({ _id: id })),
  };
  const schedule = { redistributeCourses: jest.fn(async () => 1) };
  const service = new SessionCourseService(sessionModel as never, groupModel as never, state as never, schedule as never);
  return { service, sessionModel, schedule, state };
}

describe('SessionCourseService.setCourse', () => {
  it.each(['REPORT_PENDING', 'COMPLETED', 'CANCELLED'])('refuses to change the course of a %s session', async (status) => {
    const { service, state, sessionModel } = setup();
    state.loadInOrg.mockResolvedValueOnce({ _id: sessionId, groupId, teacherId: new Types.ObjectId(teacherId), status } as never);
    await expect(service.setCourse(teacher, String(sessionId), String(A))).rejects.toMatchObject({
      message: AcademicsErrors.SESSION_COURSE_LOCKED,
    });
    expect(sessionModel.updateOne).not.toHaveBeenCalled();
  });

  it("lets the session's teacher pick a course of the group, marking it as set by hand", async () => {
    const { service, sessionModel } = setup();
    await service.setCourse(teacher, String(sessionId), String(B));
    expect(sessionModel.updateOne.mock.calls[0][1]).toEqual({ $set: { courseId: B, courseManuallySet: true } });
  });

  it('lets a group editor such as an admin do the same', async () => {
    const { service, sessionModel } = setup();
    await service.setCourse(editor, String(sessionId), String(A));
    expect(sessionModel.updateOne).toHaveBeenCalled();
  });

  it('refuses another teacher', async () => {
    const { service, sessionModel } = setup();
    await expect(service.setCourse(stranger, String(sessionId), String(A))).rejects.toThrow(
      new ForbiddenException(AcademicsErrors.NOT_SESSION_TEACHER)
    );
    expect(sessionModel.updateOne).not.toHaveBeenCalled();
  });

  it("refuses a course outside the group's curriculum", async () => {
    const { service } = setup();
    await expect(service.setCourse(teacher, String(sessionId), '64b0000000000000000000c9')).rejects.toThrow(
      new BadRequestException(AcademicsErrors.SESSION_COURSE_NOT_IN_GROUP)
    );
  });

  it('hands the session back to the automatic blocks when the course is cleared', async () => {
    const { service, sessionModel, schedule } = setup();
    await service.setCourse(teacher, String(sessionId), null);
    expect(sessionModel.updateOne.mock.calls[0][1]).toEqual({ $set: { courseManuallySet: false } });
    const [group, curriculum] = schedule.redistributeCourses.mock.calls[0] as unknown as [Types.ObjectId, { courseId: Types.ObjectId }[]];
    expect(group).toBe(groupId);
    expect(curriculum.map((c) => String(c.courseId))).toEqual([String(A), String(B)]);
  });
});
