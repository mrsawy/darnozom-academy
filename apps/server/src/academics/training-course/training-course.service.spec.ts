import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AcademicsErrors, Roles } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { TrainingCourseService } from './training-course.service';

const actor: AcademicsActor = {
  _id: '64b0000000000000000000aa',
  organizationId: '64b0000000000000000000bb',
  roleName: Roles.MANAGER,
  additionalRoles: [],
};
const programId = '64b000000000000000000022';
const levelId = '64b000000000000000000033';
const subjectId = '64b000000000000000000044';
const courseA = new Types.ObjectId('64b0000000000000000000c1');
const courseB = new Types.ObjectId('64b0000000000000000000c2');

const found = () => jest.fn(() => mockQuery({ _id: 'x' }));

function setup() {
  const courseModel = {
    exists: jest.fn(() => mockQuery(null)),
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn(async (doc) => ({ toObject: () => ({ _id: courseA, ...doc }) })),
    findOneAndUpdate: jest.fn(),
    updateOne: jest.fn(() => mockQuery({ modifiedCount: 1 })),
    bulkWrite: jest.fn(async () => ({})) as jest.Mock,
  };
  const programModel = { exists: found() };
  const levelModel = { exists: found() };
  const subjectModel = { exists: found() };
  const groupModel = { exists: jest.fn(() => mockQuery(null)) };
  const service = new TrainingCourseService(
    courseModel as never,
    programModel as never,
    levelModel as never,
    subjectModel as never,
    groupModel as never
  );
  return { service, courseModel, programModel, levelModel, subjectModel, groupModel };
}

describe('TrainingCourseService', () => {
  it('creates a course last in its program and level, with its subject and suggested sessions', async () => {
    const { service, courseModel } = setup();
    courseModel.findOne.mockReturnValue(mockQuery({ order: 3 }));
    await service.create(actor, { name: ' Juz Amma ', programId, levelId, subjectId, suggestedSessions: 12 });
    const doc = courseModel.create.mock.calls[0][0];
    expect(doc).toMatchObject({ name: 'Juz Amma', order: 4, suggestedSessions: 12 });
    expect([doc.programId, doc.levelId, doc.subjectId].map(String)).toEqual([programId, levelId, subjectId]);
    expect(String(doc.organizationId)).toBe(actor.organizationId);
  });

  it('rejects a level that is not in the organization', async () => {
    const { service, courseModel, levelModel } = setup();
    levelModel.exists.mockReturnValueOnce(mockQuery(null));
    await expect(service.create(actor, { name: 'X', programId, levelId })).rejects.toThrow(new NotFoundException(AcademicsErrors.LEVEL_NOT_FOUND));
    expect(courseModel.create).not.toHaveBeenCalled();
  });

  it('rejects a duplicate name within the same program and level', async () => {
    const { service, courseModel } = setup();
    courseModel.exists.mockReturnValueOnce(mockQuery({ _id: 'other' }));
    await expect(service.create(actor, { name: 'X', programId, levelId, order: 1 })).rejects.toThrow(
      new ConflictException(AcademicsErrors.COURSE_NAME_ALREADY_EXISTS)
    );
  });

  it('reorders exactly the courses of a program and level', async () => {
    const { service, courseModel } = setup();
    courseModel.find.mockReturnValue(mockQuery([{ _id: courseA }, { _id: courseB }]));
    await service.reorder(actor, programId, levelId, [String(courseB), String(courseA)]);
    const ops = courseModel.bulkWrite.mock.calls[0][0] as { updateOne: { filter: { _id: Types.ObjectId }; update: { $set: { order: number } } } }[];
    expect(ops.map((op) => [String(op.updateOne.filter._id), op.updateOne.update.$set.order])).toEqual([
      [String(courseB), 1],
      [String(courseA), 2],
    ]);
    await expect(service.reorder(actor, programId, levelId, [String(courseA)])).rejects.toThrow(
      new BadRequestException(AcademicsErrors.GROUP_COURSES_INVALID)
    );
  });

  it('refuses to delete a course that a group uses', async () => {
    const { service, courseModel, groupModel } = setup();
    courseModel.findOne.mockReturnValue(mockQuery({ _id: courseA }));
    groupModel.exists.mockReturnValueOnce(mockQuery({ _id: 'group' }));
    await expect(service.remove(actor, String(courseA))).rejects.toThrow(new ConflictException(AcademicsErrors.HAS_DEPENDENTS));
    expect(courseModel.updateOne).not.toHaveBeenCalled();
  });

  it('returns picked courses in the order asked and 404s a missing one', async () => {
    const { service, courseModel } = setup();
    courseModel.find.mockReturnValue(mockQuery([{ _id: courseA }, { _id: courseB }]));
    const picked = await service.findMany(actor, [String(courseB), String(courseA)]);
    expect(picked.map((c) => String(c._id))).toEqual([String(courseB), String(courseA)]);
    courseModel.find.mockReturnValue(mockQuery([{ _id: courseA }]));
    await expect(service.findMany(actor, [String(courseB)])).rejects.toThrow(new NotFoundException(AcademicsErrors.COURSE_NOT_FOUND_IN_ORGANIZATION));
  });
});
