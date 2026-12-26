import { Actions, Roles, Subjects } from '@darnozom/shared-types';
import { RoleControllerMessage } from './role.controller.message';
import type { RoleService } from '../../role.service';
import type { IUserContext } from 'src/utils/types/IUserContext.interface';

const as = (roleName: Roles, can: (action: string, subject: string) => boolean = () => true) =>
  ({ userPayload: { roleName }, userAbility: { can } }) as unknown as IUserContext;

describe('RoleControllerMessage', () => {
  const roleService = {
    findOne: jest.fn(),
    update: jest.fn().mockResolvedValue({ message: 'ok' }),
    remove: jest.fn().mockResolvedValue({ message: 'ok' }),
    create: jest.fn().mockResolvedValue({ message: 'ok' }),
  };
  const controller = new RoleControllerMessage(roleService as unknown as RoleService);

  beforeEach(() => jest.clearAllMocks());

  it('lets an academy admin update an ordinary role', async () => {
    roleService.findOne.mockResolvedValue({ name: Roles.INSTRUCTOR });
    await expect(controller.update({ id: '1', data: { permissions: [] } }, as(Roles.ADMIN))).resolves.toBeDefined();
    expect(roleService.update).toHaveBeenCalled();
  });

  it('stops an academy admin from changing or deleting the platform admin role', async () => {
    roleService.findOne.mockResolvedValue({ name: Roles.PLATFORM_ADMIN });
    await expect(controller.update({ id: '1', data: { permissions: [] } }, as(Roles.ADMIN))).rejects.toMatchObject({ error: { code: 403 } });
    await expect(controller.remove({ id: '1' }, as(Roles.ADMIN))).rejects.toMatchObject({ error: { code: 403 } });
    expect(roleService.update).not.toHaveBeenCalled();
  });

  it('stops an academy admin from changing or deleting the super admin role', async () => {
    roleService.findOne.mockResolvedValue({ name: Roles.SUPER_ADMIN });
    await expect(controller.update({ id: '1', data: { permissions: [] } }, as(Roles.ADMIN))).rejects.toMatchObject({ error: { code: 403 } });
    await expect(controller.remove({ id: '1' }, as(Roles.ADMIN))).rejects.toMatchObject({ error: { code: 403 } });
    expect(roleService.update).not.toHaveBeenCalled();
  });

  it('lets a platform admin change the platform admin role', async () => {
    roleService.findOne.mockResolvedValue({ name: Roles.PLATFORM_ADMIN });
    await expect(controller.update({ id: '1', data: { permissions: [] } }, as(Roles.PLATFORM_ADMIN))).resolves.toBeDefined();
  });

  it('gives a super admin the same reach as a platform admin, including wildcard grants', async () => {
    roleService.findOne.mockResolvedValue({ name: Roles.PLATFORM_ADMIN });
    const noAbility = as(Roles.SUPER_ADMIN, () => false);
    await expect(
      controller.update({ id: '1', data: { permissions: [{ action: Actions.MANAGE, subject: Subjects.ALL }] } }, noAbility)
    ).resolves.toBeDefined();
  });

  it('stops an academy admin from granting permissions they do not hold', async () => {
    roleService.findOne.mockResolvedValue({ name: Roles.INSTRUCTOR });
    const holdsOnlyUsers = as(Roles.ADMIN, (_action, subject) => subject === Subjects.USER);
    const grant = (subject: Subjects) => ({ id: '1', data: { permissions: [{ action: Actions.READ, subject }] } });

    await expect(controller.update(grant(Subjects.USER), holdsOnlyUsers)).resolves.toBeDefined();
    await expect(controller.update(grant(Subjects.BILLING), holdsOnlyUsers)).rejects.toMatchObject({ error: { code: 403 } });
    await expect(controller.update(grant(Subjects.ALL), as(Roles.ADMIN))).rejects.toMatchObject({ error: { code: 403 } });
    await expect(
      controller.create({ name: Roles.GUEST, permissions: [{ action: Actions.MANAGE, subject: Subjects.BILLING }] }, holdsOnlyUsers)
    ).rejects.toMatchObject({ error: { code: 403 } });
  });
});
