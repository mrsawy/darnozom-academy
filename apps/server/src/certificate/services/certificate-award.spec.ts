/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles */
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { CertificateErrors, CertificateStatus, CertificateType, GroupStatus, GroupStudentStatus, Roles } from '@darnozom/shared-types';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsActor } from 'src/academics/common/actor';
import { CertificateService } from './certificate.service';

const id = (n: number) => new Types.ObjectId(String(n).padStart(24, '0'));
const orgId = id(1);
const groupId = id(2);
const programId = id(3);
const levelId = id(4);
const studentId = id(5);
const teacherId = id(6);
const templateId = id(7);

const actor = (roleName: Roles, _id = String(teacherId)): AcademicsActor => ({ _id, organizationId: String(orgId), roleName, additionalRoles: [] });
const teacher = actor(Roles.INSTRUCTOR);
const manager = actor(Roles.MANAGER, String(id(99)));
const otherInstructor = actor(Roles.INSTRUCTOR, String(id(98)));

function setup(opts: { group?: object | null; existing?: any; template?: any } = {}) {
  const group =
    opts.group === null
      ? null
      : {
          _id: groupId,
          organizationId: orgId,
          programId,
          levelId,
          teacherId,
          status: GroupStatus.RUNNING,
          students: [{ studentId, status: GroupStudentStatus.ACTIVE }],
          ...opts.group,
        };
  const saved: any[] = [];
  // `new certModel(data)` builds a document; `certModel.findOne` finds an existing one.
  const certModel: any = jest.fn(function (this: any, data: object) {
    Object.assign(this, data);
    this.save = jest.fn(async () => {
      saved.push(this);
      return this;
    });
  });
  certModel.findOne = jest.fn().mockResolvedValue(opts.existing ?? null);
  const models = {
    group: { findOne: jest.fn().mockReturnValue(mockQuery(group)) },
    level: { findById: jest.fn().mockReturnValue(mockQuery({ _id: levelId, certificateRules: { minAttendancePercent: 80 } })) },
    user: { findById: jest.fn().mockReturnValue(mockQuery({ firstName: 'Ahmad', lastName: 'Ali' })) },
    session: { find: jest.fn().mockReturnValue(mockQuery([])) },
    org: { findById: jest.fn().mockReturnValue(mockQuery({ _id: orgId, shortCode: 'NOZOM' })) },
    program: {},
  };
  const templates = { resolve: jest.fn().mockResolvedValue(opts.template ?? { _id: 'built-in' }) };
  const counter = { getNextSequence: jest.fn().mockResolvedValue(7) };
  const service = new CertificateService(
    certModel,
    models.group as any,
    models.level as any,
    models.program as any,
    models.user as any,
    models.session as any,
    models.org as any,
    counter as any,
    templates as any
  );
  return { service, certModel, saved, models, templates, counter };
}

const dto = (extra: object = {}) => ({ groupId: String(groupId), studentId: String(studentId), type: CertificateType.PROGRAM, ...extra });

describe('CertificateService.award', () => {
  it('issues a certificate in one step, named from the student account and dated today', async () => {
    const { service, saved } = setup();
    const before = Date.now();
    const cert = await service.award(teacher, dto());

    expect(saved).toHaveLength(1);
    expect(cert).toMatchObject({
      type: CertificateType.PROGRAM,
      scopeKey: `PROGRAM:${programId}`,
      status: CertificateStatus.ISSUED,
      nameAr: 'Ahmad Ali',
      nameEn: 'Ahmad Ali',
      templateId: null,
    });
    expect(cert.serial).toMatch(/^NOZOM-\d{4}-000007$/);
    expect(cert.verificationToken).toBeTruthy();
    expect(cert.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(cert.issuedAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(String(cert.issuedBy)).toBe(teacher._id);
    expect(String(cert.nameConfirmedBy)).toBe(teacher._id);
  });

  it('uses the names and date the instructor wrote', async () => {
    const { service } = setup();
    const cert = await service.award(teacher, dto({ nameAr: 'أحمد علي', nameEn: 'Ahmad A.', issuedAt: '2026-06-01' }));

    expect(cert).toMatchObject({ nameAr: 'أحمد علي', nameEn: 'Ahmad A.' });
    expect(cert.issuedAt).toEqual(new Date('2026-06-01'));
  });

  it('reuses a single written name for both languages', async () => {
    const { service } = setup();
    const cert = await service.award(teacher, dto({ nameAr: 'أحمد علي' }));

    expect(cert).toMatchObject({ nameAr: 'أحمد علي', nameEn: 'أحمد علي' });
  });

  it.each([
    [CertificateType.PROGRAM, `PROGRAM:${programId}`],
    [CertificateType.LEVEL, `LEVEL:${programId}:${levelId}`],
    [CertificateType.GROUP, `GROUP:${groupId}`],
  ])('keys a %s certificate as %s', async (type, scopeKey) => {
    const { service, certModel } = setup();
    const cert = await service.award(teacher, dto({ type }));

    expect(cert).toMatchObject({ type, scopeKey });
    expect(certModel.findOne).toHaveBeenCalledWith({ studentId, scopeKey });
  });

  it('records the template that applied, so a later template never changes it', async () => {
    const { service, templates } = setup({ template: { _id: templateId } });
    const cert = await service.award(teacher, dto());

    expect(templates.resolve).toHaveBeenCalledWith(String(orgId), {
      groupId: String(groupId),
      programId: String(programId),
      levelId: String(levelId),
    });
    expect(String(cert.templateId)).toBe(String(templateId));
  });

  it('records how the student did without blocking the award: the instructor decides', async () => {
    const { service, models } = setup();
    // One completed session the student missed: 0 % attendance against a rule of 80 %.
    models.session.find.mockReturnValue(mockQuery([{ attendance: [], report: { evaluations: [] } }]));
    const cert = await service.award(teacher, dto());

    expect(cert.eligibility).toMatchObject({ isEligible: false, failedRules: ['attendance'] });
    expect(cert.status).toBe(CertificateStatus.ISSUED);
  });

  it('lets the group teacher and organization editors award, and no one else', async () => {
    await expect(setup().service.award(teacher, dto())).resolves.toBeDefined();
    await expect(setup().service.award(manager, dto())).resolves.toBeDefined();
    await expect(setup().service.award(otherInstructor, dto())).rejects.toThrow(new ForbiddenException(CertificateErrors.NOT_GROUP_TEACHER));
  });

  it('rejects a student who is not in the group or has withdrawn', async () => {
    const stranger = String(id(50));
    await expect(setup().service.award(teacher, dto({ studentId: stranger }))).rejects.toThrow(
      new BadRequestException(CertificateErrors.STUDENT_NOT_IN_GROUP)
    );
    const withdrawn = setup({ group: { students: [{ studentId, status: GroupStudentStatus.WITHDRAWN }] } });
    await expect(withdrawn.service.award(teacher, dto())).rejects.toThrow(new BadRequestException(CertificateErrors.STUDENT_NOT_IN_GROUP));
  });

  it('does not find a group of another organization', async () => {
    const { service, models } = setup({ group: null });
    await expect(service.award(teacher, dto())).rejects.toThrow(new NotFoundException(CertificateErrors.CERTIFICATE_NOT_FOUND));
    expect(models.group.findOne).toHaveBeenCalledWith(expect.objectContaining({ organizationId: orgId, deletedAt: null }));
  });

  it('refuses a second certificate for the same thing', async () => {
    const { service, saved } = setup({ existing: { status: CertificateStatus.ISSUED } });
    await expect(service.award(teacher, dto())).rejects.toThrow(new ConflictException(CertificateErrors.CERTIFICATE_ALREADY_ISSUED));
    expect(saved).toHaveLength(0);
  });

  it('issues the pending certificate of the older review flow instead of making another', async () => {
    const pending: any = {
      status: CertificateStatus.NAME_REVIEW,
      save: jest.fn(async () => pending),
      groupId,
      programId,
      levelId,
      organizationId: orgId,
    };
    const { service, certModel } = setup({ existing: pending });
    const cert = await service.award(teacher, dto({ type: CertificateType.GROUP }));

    expect(certModel).not.toHaveBeenCalled();
    expect(cert).toBe(pending);
    expect(cert.status).toBe(CertificateStatus.ISSUED);
  });

  it('turns a concurrent duplicate into a conflict', async () => {
    const { service, certModel } = setup();
    certModel.mockImplementationOnce(function (this: any, data: object) {
      Object.assign(this, data);
      this.save = jest.fn().mockRejectedValue({ code: 11_000 });
    });
    await expect(service.award(teacher, dto())).rejects.toThrow(new ConflictException(CertificateErrors.CERTIFICATE_ALREADY_EXISTS));
  });
});
