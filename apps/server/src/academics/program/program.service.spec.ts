import { ConflictException, NotFoundException } from '@nestjs/common';
import { AcademicsErrors, Roles } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from '../common/actor';
import { ProgramService } from './program.service';

const actor: AcademicsActor = {
  _id: '64b0000000000000000000aa',
  organizationId: '64b0000000000000000000bb',
  roleName: Roles.MANAGER,
  additionalRoles: [],
};
const programId = '64b0000000000000000000cc';

function setup() {
  const programModel = { find: jest.fn(), findOne: jest.fn(), findOneAndUpdate: jest.fn(), create: jest.fn(), updateOne: jest.fn() };
  const courseModel = { exists: jest.fn().mockReturnValue(mockQuery(null)) };
  const groupModel = { exists: jest.fn().mockReturnValue(mockQuery(null)) };
  const service = new ProgramService(programModel as never, courseModel as never, groupModel as never);
  return { service, programModel, courseModel, groupModel };
}

describe('ProgramService', () => {
  it('creates a program in the actor organization with a trimmed name', async () => {
    const { service, programModel } = setup();
    programModel.findOne.mockReturnValue(mockQuery(null));
    programModel.create.mockResolvedValue({ toObject: () => ({ _id: programId, name: 'Quran' }) });

    await expect(service.create(actor, { name: ' Quran ' })).resolves.toEqual({ _id: programId, name: 'Quran' });
    const created = programModel.create.mock.calls[0][0];
    expect(String(created.organizationId)).toBe(actor.organizationId);
    expect(created.name).toBe('Quran');
  });

  it('rejects a duplicate name in the same organization', async () => {
    const { service, programModel } = setup();
    programModel.findOne.mockReturnValue(mockQuery({ _id: 'other' }));
    await expect(service.create(actor, { name: 'Quran' })).rejects.toThrow(new ConflictException(AcademicsErrors.PROGRAM_NAME_ALREADY_EXISTS));
    expect(programModel.create).not.toHaveBeenCalled();
  });

  it('scopes updates to the actor organization and 404s otherwise', async () => {
    const { service, programModel } = setup();
    programModel.findOne.mockReturnValue(mockQuery(null));
    programModel.findOneAndUpdate.mockReturnValue(mockQuery(null));
    await expect(service.update(actor, programId, { name: 'New' })).rejects.toThrow(new NotFoundException(AcademicsErrors.PROGRAM_NOT_FOUND));
    expect(String(programModel.findOneAndUpdate.mock.calls[0][0].organizationId)).toBe(actor.organizationId);
  });

  it('refuses to delete a program that still has courses', async () => {
    const { service, programModel, courseModel } = setup();
    programModel.findOne.mockReturnValue(mockQuery({ _id: programId }));
    courseModel.exists.mockReturnValue(mockQuery({ _id: 'course' }));
    await expect(service.remove(actor, programId)).rejects.toThrow(new ConflictException(AcademicsErrors.HAS_DEPENDENTS));
    expect(programModel.updateOne).not.toHaveBeenCalled();
  });

  it('refuses to delete a program that still has groups', async () => {
    const { service, programModel, groupModel } = setup();
    programModel.findOne.mockReturnValue(mockQuery({ _id: programId }));
    groupModel.exists.mockReturnValue(mockQuery({ _id: 'group' }));
    await expect(service.remove(actor, programId)).rejects.toThrow(new ConflictException(AcademicsErrors.HAS_DEPENDENTS));
  });

  it('soft-deletes a program without courses', async () => {
    const { service, programModel } = setup();
    programModel.findOne.mockReturnValue(mockQuery({ _id: programId }));
    programModel.updateOne.mockReturnValue(mockQuery({ modifiedCount: 1 }));
    await expect(service.remove(actor, programId)).resolves.toEqual({ message: 'academicsDeletedSuccessfully' });
    expect(programModel.updateOne.mock.calls[0][1].$set.deletedAt).toBeInstanceOf(Date);
  });
});
