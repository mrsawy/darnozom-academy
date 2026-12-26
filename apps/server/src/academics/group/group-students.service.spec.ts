import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AcademicsErrors, CertificateErrors, FinalResult, GroupPaymentStatus, GroupStatus, GroupStudentStatus, Roles } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { GroupStudentsService } from './group-students.service';

const ORG = '64b0000000000000000000bb';
const staff: AcademicsActor = { _id: '64b0000000000000000000aa', organizationId: ORG, roleName: Roles.MANAGER, additionalRoles: [] };
const groupId = new Types.ObjectId('64b000000000000000000011');
const studentId = '64b000000000000000000055';
const existingStudent = new Types.ObjectId('64b000000000000000000066');

const group = (over: Record<string, unknown> = {}) => ({
  _id: groupId,
  status: GroupStatus.FORMING,
  students: [{ studentId: existingStudent, paymentStatus: GroupPaymentStatus.UNPAID }],
  ...over,
});

function setup() {
  const groupModel = { findOne: jest.fn(), updateOne: jest.fn() };
  const userModel = { find: jest.fn(), findOne: jest.fn() };
  const state = {
    loadInOrg: jest.fn(),
    loadForWrite: jest.fn(),
    syncReadiness: jest.fn(async (id) => ({ _id: id })),
    toView: jest.fn(async (g) => ({ ...g, readiness: {} })),
  };
  const subscriptions = { removeForStudent: jest.fn(async () => undefined) };
  const service = new GroupStudentsService(groupModel as never, userModel as never, state as never, subscriptions as never);
  return { service, groupModel, userModel, state, subscriptions };
}

describe('GroupStudentsService', () => {
  describe('studentCandidates', () => {
    it('finds students despite a small typo, best match first, and ignores regex characters', async () => {
      const { service, state, userModel } = setup();
      state.loadInOrg.mockResolvedValue(group());
      const exact = { _id: new Types.ObjectId(), firstName: 'Ahmed', lastName: 'Youssef' };
      const typo = { _id: new Types.ObjectId(), firstName: 'Ahmad', lastName: 'Hassan' };
      const other = { _id: new Types.ObjectId(), firstName: 'Sara', lastName: 'Ali' };
      userModel.find
        .mockReturnValueOnce(mockQuery([other, typo, exact]))
        .mockReturnValueOnce(mockQuery([other, typo, exact]));
      await expect(service.studentCandidates(staff, String(groupId), 'ahmed')).resolves.toEqual([exact, typo]);
      userModel.find.mockReturnValueOnce(mockQuery([exact])).mockReturnValueOnce(mockQuery([]));
      await expect(service.studentCandidates(staff, String(groupId), '(a.*')).resolves.toEqual([]);
    });

    it('only returns organization students not already in the group, at most 20', async () => {
      const { service, state, userModel } = setup();
      state.loadInOrg.mockResolvedValue(group());
      const query = mockQuery([]);
      userModel.find.mockReturnValue(query);
      await service.studentCandidates(staff, String(groupId));
      const filter = userModel.find.mock.calls[0][0];
      expect(filter.roleName).toBe(Roles.STUDENT);
      expect(String(filter.organizationId)).toBe(ORG);
      expect(filter._id.$nin).toEqual([existingStudent]);
      expect(filter.$or).toBeUndefined();
      expect(query.limit).toHaveBeenCalledWith(20);
    });
  });

  describe('addStudent', () => {
    it('rejects users that are not students of the organization', async () => {
      const { service, state, userModel } = setup();
      state.loadForWrite.mockResolvedValue(group());
      userModel.findOne.mockReturnValue(mockQuery(null));
      await expect(service.addStudent(staff, String(groupId), studentId)).rejects.toThrow(
        new BadRequestException(AcademicsErrors.STUDENT_NOT_FOUND_IN_ORGANIZATION)
      );
    });

    it('rejects a student already in the group', async () => {
      const { service, state, userModel } = setup();
      state.loadForWrite.mockResolvedValue(group());
      userModel.findOne.mockReturnValue(mockQuery({ _id: existingStudent }));
      await expect(service.addStudent(staff, String(groupId), String(existingStudent))).rejects.toThrow(
        new ConflictException(AcademicsErrors.STUDENT_ALREADY_IN_GROUP)
      );
    });

    it('rejects when the conditional push matches nothing because the student was added concurrently', async () => {
      const { service, state, userModel, groupModel } = setup();
      state.loadForWrite.mockResolvedValue(group());
      userModel.findOne.mockReturnValue(mockQuery({ _id: new Types.ObjectId(studentId) }));
      groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 0 }));
      groupModel.findOne.mockReturnValue(mockQuery(group({ students: [] })));

      await expect(service.addStudent(staff, String(groupId), studentId)).rejects.toThrow(
        new ConflictException(AcademicsErrors.STUDENT_ALREADY_IN_GROUP)
      );
      const filter = groupModel.updateOne.mock.calls[0][0];
      expect(filter.$expr).toBeUndefined();
      expect(filter.status).toEqual({ $ne: GroupStatus.CANCELLED });
    });

    it('adds an unpaid student and re-evaluates readiness', async () => {
      const { service, state, userModel, groupModel } = setup();
      state.loadForWrite.mockResolvedValue(group());
      userModel.findOne.mockReturnValue(mockQuery({ _id: new Types.ObjectId(studentId) }));
      groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
      await service.addStudent(staff, String(groupId), studentId);
      const pushed = groupModel.updateOne.mock.calls[0][1].$push.students;
      expect(String(pushed.studentId)).toBe(studentId);
      expect(pushed.paymentStatus).toBe(GroupPaymentStatus.UNPAID);
      expect(pushed.whatsappAdded).toBe(true);
      expect(state.syncReadiness).toHaveBeenCalledWith(groupId);
    });
  });

  it('404s removing a student who is not in the group', async () => {
    const { service, state } = setup();
    state.loadForWrite.mockResolvedValue(group());
    await expect(service.removeStudent(staff, String(groupId), studentId)).rejects.toThrow(
      new NotFoundException(AcademicsErrors.STUDENT_NOT_IN_GROUP)
    );
  });
});

describe('GroupStudentsService with withdrawn students', () => {
  // eslint-disable-next-line unicorn/consistent-function-scoping -- builder local to this describe
  const entry = (status?: GroupStudentStatus) => ({
    studentId: existingStudent,
    paymentStatus: GroupPaymentStatus.UNPAID,
    ...(status ? { status } : {}),
  });

  it('adds the student as ACTIVE with no capacity limit', async () => {
    const { service, groupModel, state, userModel } = setup();
    state.loadForWrite.mockResolvedValue(group({ students: [] }));
    userModel.findOne.mockReturnValue(mockQuery({ _id: new Types.ObjectId(studentId) }));
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.addStudent(staff, String(groupId), studentId);
    const [filter, update] = groupModel.updateOne.mock.calls[0];
    expect(filter.$expr).toBeUndefined();
    expect(update.$push.students.status).toBe(GroupStudentStatus.ACTIVE);
  });

  it('marks a student WITHDRAWN instead of deleting them once the group is RUNNING', async () => {
    const { service, groupModel, state } = setup();
    state.loadForWrite.mockResolvedValue(group({ status: GroupStatus.RUNNING, students: [entry(GroupStudentStatus.ACTIVE)] }));
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.removeStudent(staff, String(groupId), String(existingStudent));
    const [filter, update] = groupModel.updateOne.mock.calls[0];
    expect(update.$pull).toBeUndefined();
    expect(update.$set['students.$.status']).toBe(GroupStudentStatus.WITHDRAWN);
    expect(update.$set['students.$.withdrawnAt']).toBeInstanceOf(Date);
    expect(filter['students.studentId']).toEqual(existingStudent);
  });

  it('still deletes the entry before the group starts', async () => {
    const { service, groupModel, state } = setup();
    state.loadForWrite.mockResolvedValue(group({ students: [entry(GroupStudentStatus.ACTIVE)] }));
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.removeStudent(staff, String(groupId), String(existingStudent));
    expect(groupModel.updateOne.mock.calls[0][1].$pull).toBeDefined();
  });

  it('removes the leaving student\'s subscription', async () => {
    const { service, groupModel, state, subscriptions } = setup();
    state.loadForWrite.mockResolvedValue(group({ students: [entry(GroupStudentStatus.ACTIVE)] }));
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.removeStudent(staff, String(groupId), String(existingStudent));
    expect(subscriptions.removeForStudent).toHaveBeenCalledWith(staff, String(groupId), String(existingStudent));
  });

  it('cannot remove a student who is already WITHDRAWN', async () => {
    const { service, state } = setup();
    state.loadForWrite.mockResolvedValue(group({ status: GroupStatus.RUNNING, students: [entry(GroupStudentStatus.WITHDRAWN)] }));
    await expect(service.removeStudent(staff, String(groupId), String(existingStudent))).rejects.toThrow(
      new NotFoundException(AcademicsErrors.STUDENT_NOT_IN_GROUP)
    );
  });

  it('markWithdrawn flips only that student entry', async () => {
    const { service, groupModel } = setup();
    groupModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await service.markWithdrawn(groupId, String(existingStudent));
    const [filter, update] = groupModel.updateOne.mock.calls[0];
    expect(filter).toEqual({ _id: groupId, 'students.studentId': existingStudent });
    expect(update.$set['students.$.status']).toBe(GroupStudentStatus.WITHDRAWN);
  });

  describe('setFinalResult', () => {
    const teacherId = '64b0000000000000000000ee';
    const teacherActor: AcademicsActor = {
      _id: teacherId,
      organizationId: ORG,
      roleName: Roles.INSTRUCTOR,
      additionalRoles: [],
    };
    const managerActor: AcademicsActor = {
      _id: '64b0000000000000000000ff',
      organizationId: ORG,
      roleName: Roles.MANAGER,
      additionalRoles: [Roles.MANAGER],
    };
    const runningGroup = (over: Record<string, unknown> = {}) => ({
      _id: groupId,
      status: GroupStatus.RUNNING,
      teacherId: new Types.ObjectId(teacherId),
      students: [
        {
          studentId: existingStudent,
          status: GroupStudentStatus.ACTIVE,
          paymentStatus: GroupPaymentStatus.PAID,
        },
      ],
      ...over,
    });

    it('rejects if group is not RUNNING or COMPLETED', async () => {
      const { service, state } = setup();
      state.loadInOrg.mockResolvedValue(group({ status: GroupStatus.FORMING }));
      await expect(service.setFinalResult(teacherActor, String(groupId), String(existingStudent), FinalResult.PASS)).rejects.toThrow(
        new BadRequestException(CertificateErrors.GROUP_NOT_COMPLETED)
      );
    });

    it('rejects if actor is not the teacher and not privileged', async () => {
      const { service, state } = setup();
      state.loadInOrg.mockResolvedValue(runningGroup());
      const otherInstructor: AcademicsActor = {
        _id: '64b000000000000000000099',
        organizationId: ORG,
        roleName: Roles.INSTRUCTOR,
        additionalRoles: [],
      };
      await expect(service.setFinalResult(otherInstructor, String(groupId), String(existingStudent), FinalResult.PASS)).rejects.toThrow(
        new ForbiddenException(CertificateErrors.NOT_GROUP_TEACHER)
      );
    });

    it('allows assigned teacher to set PASS for active student', async () => {
      const { service, state, groupModel } = setup();
      state.loadInOrg.mockResolvedValue(runningGroup());
      state.toView = jest.fn().mockImplementation((g) => ({ ...g, readiness: {} }));
      groupModel.updateOne.mockReturnValue(mockQuery({ matchedCount: 1, modifiedCount: 1 }));

      const res = await service.setFinalResult(teacherActor, String(groupId), String(existingStudent), FinalResult.PASS);

      expect(res).toBeDefined();
      const [filter, update] = groupModel.updateOne.mock.calls[0];
      expect(filter).toEqual({ _id: groupId, 'students.studentId': existingStudent });
      expect(update.$set['students.$.finalResult']).toBe(FinalResult.PASS);
      expect(update.$set['students.$.finalResultBy']).toEqual(new Types.ObjectId(teacherId));
      expect(update.$set['students.$.finalResultAt']).toBeInstanceOf(Date);
    });

    it('allows manager to set FAIL for completed group', async () => {
      const { service, state, groupModel } = setup();
      state.loadInOrg.mockResolvedValue(runningGroup({ status: GroupStatus.COMPLETED }));
      state.toView = jest.fn().mockImplementation((g) => ({ ...g, readiness: {} }));
      groupModel.updateOne.mockReturnValue(mockQuery({ matchedCount: 1, modifiedCount: 1 }));

      const res = await service.setFinalResult(managerActor, String(groupId), String(existingStudent), FinalResult.FAIL);

      expect(res).toBeDefined();
      expect(groupModel.updateOne.mock.calls[0][1].$set['students.$.finalResult']).toBe(FinalResult.FAIL);
    });

    it('rejects if student is not found or WITHDRAWN', async () => {
      const { service, state } = setup();
      state.loadInOrg.mockResolvedValue(
        runningGroup({
          students: [
            {
              studentId: existingStudent,
              status: GroupStudentStatus.WITHDRAWN,
            },
          ],
        })
      );

      await expect(service.setFinalResult(teacherActor, String(groupId), String(existingStudent), FinalResult.PASS)).rejects.toThrow(
        new NotFoundException(AcademicsErrors.STUDENT_NOT_IN_GROUP)
      );
    });
  });
});
