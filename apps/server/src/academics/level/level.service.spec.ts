import { BadRequestException, ConflictException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AcademicsErrors, AgeRangeErrors, Roles } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { LevelService } from './level.service';

const actor: AcademicsActor = {
  _id: '64b0000000000000000000aa',
  organizationId: '64b0000000000000000000bb',
  roleName: Roles.MANAGER,
  additionalRoles: [],
};
const levelId = '64b0000000000000000000ee';
const rangeA = '64b0000000000000000000c1';
const rangeB = '64b0000000000000000000c2';

function setup() {
  const levelModel = { find: jest.fn(), findOne: jest.fn(), findOneAndUpdate: jest.fn(), create: jest.fn(), updateOne: jest.fn(), exists: jest.fn() };
  const courseModel = { exists: jest.fn() };
  const ageRangeModel = { countDocuments: jest.fn(), find: jest.fn() };
  const groupModel = { exists: jest.fn() };
  const service = new LevelService(levelModel as never, courseModel as never, ageRangeModel as never, groupModel as never);
  levelModel.exists.mockReturnValue(mockQuery(null));
  return { service, levelModel, courseModel, ageRangeModel, groupModel };
}

describe('LevelService', () => {
  it('lists the organization levels with their age ranges, in the level order', async () => {
    const { service, levelModel, ageRangeModel } = setup();
    const a = { _id: new Types.ObjectId(rangeA), nameEn: '3-5', nameAr: '٣-٥', minAge: 3, maxAge: 5 };
    const b = { _id: new Types.ObjectId(rangeB), nameEn: '6-8', nameAr: '٦-٨', minAge: 6, maxAge: 8 };
    levelModel.find.mockReturnValue(mockQuery([{ _id: levelId, name: 'Baraem', ageRangeIds: [b._id, a._id] }]));
    ageRangeModel.find.mockReturnValue(mockQuery([a, b]));
    const [level] = await service.findAll(actor);
    expect(level.ageRanges).toEqual([b, a]);
    const [filter] = levelModel.find.mock.calls[0];
    expect(String(filter.organizationId)).toBe(actor.organizationId);
    expect(filter.deletedAt).toBeNull();
  });

  it('rejects a duplicate name in the organization', async () => {
    const { service, levelModel } = setup();
    levelModel.exists.mockReturnValue(mockQuery({ _id: 'existing' }));
    await expect(service.create(actor, { name: 'Baraem' })).rejects.toThrow(new ConflictException(AcademicsErrors.LEVEL_NAME_ALREADY_EXISTS));
    expect(levelModel.create).not.toHaveBeenCalled();
  });

  it('creates a level after the last one, with its age ranges', async () => {
    const { service, levelModel, ageRangeModel } = setup();
    ageRangeModel.countDocuments.mockReturnValue(mockQuery(2));
    levelModel.findOne.mockReturnValue(mockQuery({ order: 4 }));
    levelModel.create.mockResolvedValue({ toObject: () => ({ _id: levelId }) });
    await expect(service.create(actor, { name: ' Baraem ', ageRangeIds: [rangeA, rangeB, rangeA] })).resolves.toEqual({ _id: levelId });
    const data = levelModel.create.mock.calls[0][0];
    expect(String(data.organizationId)).toBe(actor.organizationId);
    expect(data.name).toBe('Baraem');
    expect(data.order).toBe(5);
    expect(data.ageRangeIds.map(String)).toEqual([rangeA, rangeB]);
  });

  it('rejects an unknown age range', async () => {
    const { service, levelModel, ageRangeModel } = setup();
    ageRangeModel.countDocuments.mockReturnValue(mockQuery(1));
    await expect(service.create(actor, { name: 'Baraem', order: 1, ageRangeIds: [rangeA, rangeB] })).rejects.toThrow(
      new BadRequestException(AgeRangeErrors.AGE_RANGE_NOT_FOUND)
    );
    expect(levelModel.create).not.toHaveBeenCalled();
  });

  it('refuses to delete a level that courses use', async () => {
    const { service, levelModel, courseModel, groupModel } = setup();
    levelModel.findOne.mockReturnValue(mockQuery({ _id: levelId }));
    courseModel.exists.mockReturnValue(mockQuery({ _id: 'course' }));
    groupModel.exists.mockReturnValue(mockQuery(null));
    await expect(service.remove(actor, levelId)).rejects.toThrow(new ConflictException(AcademicsErrors.HAS_DEPENDENTS));
  });

  it('refuses to delete a level that groups use', async () => {
    const { service, levelModel, courseModel, groupModel } = setup();
    levelModel.findOne.mockReturnValue(mockQuery({ _id: levelId }));
    courseModel.exists.mockReturnValue(mockQuery(null));
    groupModel.exists.mockReturnValue(mockQuery({ _id: 'group' }));
    await expect(service.remove(actor, levelId)).rejects.toThrow(new ConflictException(AcademicsErrors.HAS_DEPENDENTS));
  });
});
