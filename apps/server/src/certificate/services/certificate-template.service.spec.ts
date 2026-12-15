/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles */
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { CertificateErrors, CertificateOrientation, CertificateTemplateScope as Scope, Roles } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from 'src/academics/common/actor';
import { BUILT_IN_LAYOUT } from '../domain/certificate-template';
import { CertificateTemplateService, BUILT_IN_TEMPLATE } from './certificate-template.service';

const id = (n: number) => new Types.ObjectId(String(n).padStart(24, '0'));
const orgId = id(1);
const groupId = id(2);
const programId = id(3);
const levelId = id(4);
const teacherId = id(6);

const actor = (roleName: Roles, _id = String(id(90)), organizationId = String(orgId)): AcademicsActor => ({
  _id,
  organizationId,
  roleName,
  additionalRoles: [],
});
const manager = actor(Roles.MANAGER);
const teacher = actor(Roles.INSTRUCTOR, String(teacherId));
const otherInstructor = actor(Roles.INSTRUCTOR, String(id(91)));
const student = actor(Roles.STUDENT);
const platformAdmin = actor(Roles.SUPER_ADMIN, String(id(92)), '');

const layout = {
  name: { x: 50, y: 40, size: 6, color: '#111111', align: 'center' as const },
  date: { x: 50, y: 70, size: 3, color: '#111111', align: 'center' as const },
};
const payload = (extra: object = {}) =>
  ({ scope: Scope.ORGANIZATION, name: 'Default', fileKey: 'certs/bg.png', orientation: CertificateOrientation.LANDSCAPE, layout, ...extra }) as any;

function setup(opts: { fileExists?: boolean; referencesExist?: boolean } = {}) {
  const created = { _id: id(40), toObject: () => ({ _id: id(40) }) };
  const templateModel = {
    find: jest.fn().mockReturnValue(mockQuery([])),
    findOne: jest.fn().mockReturnValue(mockQuery(null)),
    create: jest.fn().mockResolvedValue(created),
    updateMany: jest.fn().mockReturnValue(mockQuery({})),
    updateOne: jest.fn().mockReturnValue(mockQuery({})),
  };
  const groupModel = {
    findOne: jest.fn().mockReturnValue(mockQuery({ _id: groupId, programId, levelId, teacherId })),
    exists: jest.fn().mockReturnValue(mockQuery(opts.referencesExist === false ? null : { _id: groupId })),
  };
  const levelModel = { exists: jest.fn().mockReturnValue(mockQuery(opts.referencesExist === false ? null : { _id: levelId })) };
  const programModel = { exists: jest.fn().mockReturnValue(mockQuery(opts.referencesExist === false ? null : { _id: programId })) };
  const files = { fileExists: jest.fn().mockResolvedValue(opts.fileExists ?? true), getFileUrl: jest.fn().mockResolvedValue('https://cdn/bg.png') };
  const service = new CertificateTemplateService(templateModel as any, groupModel as any, levelModel as any, programModel as any, files as any);
  return { service, templateModel, groupModel, files };
}

describe('CertificateTemplateService', () => {
  describe('resolve', () => {
    it('reads the organization templates and the system default', async () => {
      const { service, templateModel } = setup();
      await service.resolve(String(orgId), { groupId: String(groupId), programId: String(programId), levelId: String(levelId) });

      expect(templateModel.find).toHaveBeenCalledWith({ organizationId: { $in: [null, orgId] }, supersededAt: null });
    });

    it('picks the most specific template that applies', async () => {
      const { service, templateModel } = setup();
      const org = { _id: id(10), scope: Scope.ORGANIZATION };
      const group = { _id: id(11), scope: Scope.GROUP, groupId };
      const elsewhere = { _id: id(12), scope: Scope.GROUP, groupId: id(77) };
      templateModel.find.mockReturnValue(mockQuery([org, elsewhere, group]));

      const picked = await service.resolve(String(orgId), { groupId: String(groupId), programId: String(programId), levelId: String(levelId) });

      expect(picked).toBe(group);
    });

    it('falls back to the built-in plain design when nothing was uploaded', async () => {
      const { service } = setup();
      const picked = await service.resolve(String(orgId), { groupId: String(groupId), programId: String(programId), levelId: String(levelId) });

      expect(picked).toBe(BUILT_IN_TEMPLATE);
      expect(picked.fileKey).toBeNull();
      expect(picked.layout).toBe(BUILT_IN_LAYOUT);
    });
  });

  describe('set', () => {
    it('creates the new template, then supersedes the scope’s previous one', async () => {
      const { service, templateModel } = setup();
      await service.set(manager, payload({ scope: Scope.PROGRAM, programId: String(programId) }));

      expect(templateModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: orgId, scope: Scope.PROGRAM, programId, levelId: null, groupId: null, fileKey: 'certs/bg.png' })
      );
      expect(templateModel.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: orgId, scope: Scope.PROGRAM, programId, supersededAt: null, _id: { $ne: id(40) } }),
        { $set: { supersededAt: expect.any(Date) } }
      );
    });

    it('stores a level template for one program only when it names the program', async () => {
      const { service, templateModel } = setup();
      await service.set(manager, payload({ scope: Scope.LEVEL, levelId: String(levelId) }));
      await service.set(manager, payload({ scope: Scope.LEVEL, levelId: String(levelId), programId: String(programId) }));

      expect(templateModel.create.mock.calls[0][0]).toMatchObject({ levelId, programId: null });
      expect(templateModel.create.mock.calls[1][0]).toMatchObject({ levelId, programId });
    });

    it('ignores ids that do not belong to the scope', async () => {
      const { service, templateModel } = setup();
      await service.set(manager, payload({ scope: Scope.ORGANIZATION, programId: String(programId), groupId: String(groupId) }));

      expect(templateModel.create.mock.calls[0][0]).toMatchObject({ programId: null, levelId: null, groupId: null });
    });

    it('keeps the system default platform-wide: no organization, platform admins only', async () => {
      const { service, templateModel } = setup();
      await service.set(platformAdmin, payload({ scope: Scope.SYSTEM }));
      expect(templateModel.create).toHaveBeenCalledWith(expect.objectContaining({ organizationId: null, scope: Scope.SYSTEM }));

      await expect(service.set(manager, payload({ scope: Scope.SYSTEM }))).rejects.toThrow(
        new ForbiddenException(CertificateErrors.CERTIFICATE_TEMPLATE_ACCESS_DENIED)
      );
    });

    it('lets a group’s teacher set its template, but not another instructor, a student or other scopes', async () => {
      const group = payload({ scope: Scope.GROUP, groupId: String(groupId) });
      await expect(setup().service.set(teacher, group)).resolves.toBeDefined();
      await expect(setup().service.set(otherInstructor, group)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(setup().service.set(student, group)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(setup().service.set(teacher, payload({ scope: Scope.PROGRAM, programId: String(programId) }))).rejects.toBeInstanceOf(
        ForbiddenException
      );
      await expect(setup().service.set(teacher, payload({ scope: Scope.ORGANIZATION }))).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a program, level or group of another organization', async () => {
      const { service, templateModel } = setup({ referencesExist: false });
      await expect(service.set(manager, payload({ scope: Scope.PROGRAM, programId: String(programId) }))).rejects.toThrow(
        new NotFoundException(CertificateErrors.CERTIFICATE_TEMPLATE_SCOPE_INVALID)
      );
      expect(templateModel.create).not.toHaveBeenCalled();
    });

    it('rejects an upload that never reached storage', async () => {
      const { service, templateModel } = setup({ fileExists: false });
      await expect(service.set(manager, payload())).rejects.toThrow(new BadRequestException(CertificateErrors.CERTIFICATE_TEMPLATE_FILE_INVALID));
      expect(templateModel.create).not.toHaveBeenCalled();
    });

    it('accepts a template without a background: the built-in plain design with its own layout', async () => {
      const { service, templateModel, files } = setup();
      await service.set(manager, payload({ fileKey: null }));

      expect(files.fileExists).not.toHaveBeenCalled();
      expect(templateModel.create.mock.calls[0][0]).toMatchObject({ fileKey: null, layout: { serial: null, qr: null } });
    });
  });

  describe('remove', () => {
    it('supersedes the template so its scope falls back to the next one up', async () => {
      const { service, templateModel } = setup();
      templateModel.findOne.mockReturnValue(mockQuery({ _id: id(40), organizationId: orgId, scope: Scope.PROGRAM, programId, supersededAt: null }));

      await expect(service.remove(manager, String(id(40)))).resolves.toEqual({ removed: true });
      expect(templateModel.updateOne).toHaveBeenCalledWith({ _id: id(40) }, { $set: { supersededAt: expect.any(Date) } });
    });

    it('does not remove a template twice, another organization’s, or one the actor may not manage', async () => {
      const gone = setup();
      gone.templateModel.findOne.mockReturnValue(mockQuery({ _id: id(40), scope: Scope.PROGRAM, supersededAt: new Date() }));
      await expect(gone.service.remove(manager, String(id(40)))).rejects.toBeInstanceOf(NotFoundException);

      const missing = setup();
      await expect(missing.service.remove(manager, String(id(40)))).rejects.toBeInstanceOf(NotFoundException);

      const system = setup();
      system.templateModel.findOne.mockReturnValue(mockQuery({ _id: id(40), organizationId: null, scope: Scope.SYSTEM, supersededAt: null }));
      await expect(system.service.remove(manager, String(id(40)))).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  it('finds a superseded template by id: certificates issued with it keep using it', async () => {
    const { service, templateModel } = setup();
    const old = { _id: id(40), supersededAt: new Date() };
    templateModel.findOne.mockReturnValue(mockQuery(old));

    await expect(service.findOne(String(orgId), id(40))).resolves.toBe(old);
    expect(templateModel.findOne).toHaveBeenCalledWith({ _id: id(40), organizationId: { $in: [null, orgId] } });
  });
});
