import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as crypto from 'node:crypto';
import * as QRCode from 'qrcode';
import {
  AttendanceStatus,
  CertificateErrors,
  CertificateStatus,
  CertificateType,
  GetCertificatesFilterDto,
  GROUP_EDITOR_ROLES,
  hasAnyRole,
  ICertificatePrintData,
  GroupPaymentStatus,
  GroupStatus,
  GroupStudentStatus,
  PublicCertificateVerification,
  Roles,
  SessionStatus,
  UpdateCertificateNameDto,
} from '@darnozom/shared-types';
import { AcademicsActor } from 'src/academics/common/actor';
import { Group } from 'src/academics/group/entities/group.entity';
import { Level } from 'src/academics/level/entities/level.entity';
import { Program } from 'src/academics/program/entities/program.entity';
import { User } from 'src/user/entities/user.entity';
import { Session } from 'src/academics/session/entities/session.entity';
import { Organization } from 'src/organization/entities/organization.entity';
import { FamilyPaymentStatusService } from 'src/billing/status/family-payment-status.service';
import { Certificate } from '../entities/certificate.entity';
import { AwardCertificatePayload } from '../dto/certificate.dto';
import { certificateScopeKey } from '../domain/certificate-scope';
import { CertificateTemplateService } from './certificate-template.service';
import { CertificateCounterService } from './certificate-counter.service';
import { evaluateEligibility, StudentEligibilityInput } from '../domain/certificate-eligibility';
import { formatCertificateSerial } from '../domain/certificate-serial';
import { groupLabel } from 'src/academics/group/group-label';

const oid = (id: string | Types.ObjectId) =>
  Types.ObjectId.isValid(String(id)) ? new Types.ObjectId(String(id)) : (id as unknown as Types.ObjectId);

@Injectable()
export class CertificateService {
  constructor(
    @InjectModel(Certificate.name)
    private readonly certModel: Model<Certificate>,
    @InjectModel(Group.name)
    private readonly groupModel: Model<Group>,
    @InjectModel(Level.name)
    private readonly levelModel: Model<Level>,
    @InjectModel(Program.name)
    private readonly programModel: Model<Program>,
    @InjectModel(User.name)
    private readonly userModel: Model<User>,
    @InjectModel(Session.name)
    private readonly sessionModel: Model<Session>,
    @InjectModel(Organization.name)
    private readonly orgModel: Model<Organization>,
    private readonly counterService: CertificateCounterService,
    private readonly templates: CertificateTemplateService,
    @Optional()
    private readonly paymentStatusService?: FamilyPaymentStatusService
  ) {}

  private getBaseUrl(): string {
    return process.env.FRONTEND_URL || 'https://darnozom.com';
  }

  private isPrivilegedStaff(actor: AcademicsActor): boolean {
    const roles = [actor.roleName, ...(actor.additionalRoles || [])];
    return roles.some((r) => [Roles.MANAGER, Roles.SUPER_ADMIN, Roles.ACCOUNTANT].includes(r));
  }

  /**
   * Evaluates all active students in a completed group against the level's certificate rules.
   * Creates or updates certificates for eligible students in NAME_REVIEW status.
   */
  async evaluateGroup(actor: AcademicsActor, groupId: string): Promise<Certificate[]> {
    const group = await this.groupModel
      .findOne({
        _id: oid(groupId),
        organizationId: oid(actor.organizationId),
      })
      .lean()
      .exec();

    if (!group) {
      throw new NotFoundException(CertificateErrors.CERTIFICATE_NOT_FOUND);
    }

    if (group.status !== GroupStatus.COMPLETED) {
      throw new BadRequestException(CertificateErrors.GROUP_NOT_COMPLETED);
    }

    const level = await this.levelModel.findById(group.levelId).lean().exec();

    const completedSessions = await this.sessionModel
      .find({
        groupId: group._id,
        status: SessionStatus.COMPLETED,
        deletedAt: null,
      })
      .lean()
      .exec();

    const activeStudents = group.students.filter((s) => s.status === GroupStudentStatus.ACTIVE);

    for (const student of activeStudents) {
      const eligibility = this.eligibilityFor(student, completedSessions, level?.certificateRules);

      if (eligibility.isEligible) {
        const existingCert = await this.certModel.findOne({
          studentId: student.studentId,
          scopeKey: certificateScopeKey(CertificateType.GROUP, {
            groupId: String(group._id),
            programId: String(group.programId),
            levelId: String(group.levelId),
          }),
        });

        if (existingCert) {
          // If already issued, leave immutable
          if (existingCert.status !== CertificateStatus.ISSUED) {
            existingCert.eligibility = eligibility;
            await existingCert.save();
          }
        } else {
          // Create new certificate in NAME_REVIEW
          const studentUser = await this.userModel.findById(student.studentId).lean().exec();

          const studentFullName = `${studentUser?.firstName ?? ''} ${studentUser?.lastName ?? ''}`.trim() || 'Student';

          await this.certModel.create({
            organizationId: group.organizationId,
            groupId: group._id,
            levelId: group.levelId,
            programId: group.programId,
            studentId: student.studentId,
            type: CertificateType.GROUP,
            scopeKey: certificateScopeKey(CertificateType.GROUP, {
              groupId: String(group._id),
              programId: String(group.programId),
              levelId: String(group.levelId),
            }),
            status: CertificateStatus.NAME_REVIEW,
            eligibility,
            nameAr: studentFullName,
            nameEn: studentFullName,
            nameConfirmedBy: null,
            nameConfirmedAt: null,
          });
        }
      }
    }

    return this.certModel
      .find({
        groupId: group._id,
      })
      .exec();
  }

  /** Returns the child user IDs that belong to this parent actor. */
  private async getParentChildIds(parentId: string): Promise<Types.ObjectId[]> {
    const parentDoc = await this.userModel
      .findOne({ _id: oid(parentId) })
      .select('childUsersIds')
      .lean<{ childUsersIds?: Types.ObjectId[] }>()
      .exec();
    return parentDoc?.childUsersIds ?? [];
  }

  /**
   * Query certificates for organization, group, or student.
   */
  async find(actor: AcademicsActor, filter: GetCertificatesFilterDto): Promise<Certificate[]> {
    const query: Record<string, unknown> = {
      organizationId: oid(actor.organizationId),
    };

    if (actor.roleName === Roles.STUDENT) {
      query.studentId = oid(actor._id);
    } else if (actor.roleName === Roles.PARENT) {
      const childIds = await this.getParentChildIds(actor._id);
      if (filter.studentId) {
        const isOwnChild = childIds.some((id) => String(id) === filter.studentId);
        if (!isOwnChild) throw new ForbiddenException();
        query.studentId = oid(filter.studentId);
      } else {
        query.studentId = { $in: childIds };
      }
    } else if (filter.studentId) {
      query.studentId = oid(filter.studentId);
    }

    if (filter.groupId) {
      query.groupId = oid(filter.groupId);
    }

    if (filter.status) {
      query.status = filter.status;
    }

    if (filter.type) {
      query.type = filter.type;
    }

    // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
    return this.certModel.find(query).sort({ createdAt: -1 }).exec();
  }

  /**
   * Find single certificate by ID with authorization verification.
   */
  async findById(actor: AcademicsActor, id: string): Promise<Certificate> {
    const cert = await this.certModel.findOne({
      _id: oid(id),
      organizationId: oid(actor.organizationId),
    });

    if (!cert) {
      throw new NotFoundException(CertificateErrors.CERTIFICATE_NOT_FOUND);
    }

    if (actor.roleName === Roles.STUDENT && String(cert.studentId) !== actor._id) {
      throw new ForbiddenException();
    }

    if (actor.roleName === Roles.PARENT) {
      const childIds = await this.getParentChildIds(actor._id);
      const certStudentId = String(cert.studentId);
      if (!childIds.some((id) => String(id) === certStudentId)) {
        throw new ForbiddenException();
      }
    }

    return cert;
  }

  /**
   * Student, parent, or staff updates the Arabic and English names on a certificate.
   */
  async updateName(actor: AcademicsActor, certificateId: string, dto: UpdateCertificateNameDto): Promise<Certificate> {
    const cert = await this.certModel.findOne({
      _id: oid(certificateId),
      organizationId: oid(actor.organizationId),
    });

    if (!cert) {
      throw new NotFoundException(CertificateErrors.CERTIFICATE_NOT_FOUND);
    }

    if (cert.status === CertificateStatus.ISSUED) {
      throw new ConflictException(CertificateErrors.CERTIFICATE_IMMUTABLE);
    }

    const certStudentId = String(cert.studentId);
    const isStudent = certStudentId === actor._id;
    const isParentOfStudent = actor.roleName === Roles.PARENT && (await this.getParentChildIds(actor._id)).some((id) => String(id) === certStudentId);
    if (!isStudent && !isParentOfStudent && !this.isPrivilegedStaff(actor)) {
      throw new ForbiddenException();
    }

    const nameAr = dto.nameAr?.trim();
    const nameEn = dto.nameEn?.trim();

    if (!nameAr || !nameEn) {
      throw new BadRequestException(CertificateErrors.CERTIFICATE_NAME_REQUIRED);
    }

    if (nameAr.length > 100 || nameEn.length > 100) {
      throw new BadRequestException(CertificateErrors.CERTIFICATE_NAME_TOO_LONG);
    }

    cert.nameAr = nameAr;
    cert.nameEn = nameEn;
    return cert.save();
  }

  /**
   * Confirms the reviewed names on the certificate.
   */
  async confirmName(actor: AcademicsActor, certificateId: string): Promise<Certificate> {
    const cert = await this.certModel.findOne({
      _id: oid(certificateId),
      organizationId: oid(actor.organizationId),
    });

    if (!cert) {
      throw new NotFoundException(CertificateErrors.CERTIFICATE_NOT_FOUND);
    }

    if (cert.status === CertificateStatus.ISSUED) {
      throw new ConflictException(CertificateErrors.CERTIFICATE_IMMUTABLE);
    }

    const certStudentId2 = String(cert.studentId);
    const isStudent2 = certStudentId2 === actor._id;
    const isParentOfStudent2 =
      actor.roleName === Roles.PARENT && (await this.getParentChildIds(actor._id)).some((id) => String(id) === certStudentId2);
    if (!isStudent2 && !isParentOfStudent2 && !this.isPrivilegedStaff(actor)) {
      throw new ForbiddenException();
    }

    cert.nameConfirmedBy = oid(actor._id);
    cert.nameConfirmedAt = new Date();
    return cert.save();
  }

  /**
   * Issues a certificate: generates atomic serial number, verification token, QR code,
   * and transitions status to ISSUED.
   */
  async issueCertificate(actor: AcademicsActor, certificateId: string): Promise<Certificate> {
    const cert = await this.certModel.findOne({
      _id: oid(certificateId),
      organizationId: oid(actor.organizationId),
    });

    if (!cert) {
      throw new NotFoundException(CertificateErrors.CERTIFICATE_NOT_FOUND);
    }

    if (cert.status === CertificateStatus.ISSUED) {
      throw new ConflictException(CertificateErrors.CERTIFICATE_ALREADY_ISSUED);
    }

    if (!cert.nameConfirmedAt) {
      throw new BadRequestException(CertificateErrors.CERTIFICATE_NAME_NOT_CONFIRMED);
    }

    if (!cert.eligibility?.isEligible) {
      throw new BadRequestException(CertificateErrors.STUDENT_NOT_ELIGIBLE);
    }

    await this.stamp(cert, actor, new Date());
    return cert.save();
  }

  /** How the student did in the group against the level's rules. Advisory when an instructor awards a certificate. */
  private eligibilityFor(
    student: { studentId: Types.ObjectId; finalResult?: string | null; paymentStatus?: string | null },
    completedSessions: Pick<Session, 'attendance' | 'report'>[],
    rules: Level['certificateRules']
  ) {
    const studentIdStr = String(student.studentId);
    const attendedCount = completedSessions.filter((session) =>
      session.attendance?.some(
        (a) => String(a.studentId) === studentIdStr && [AttendanceStatus.PRESENT, AttendanceStatus.LATE, AttendanceStatus.EXCUSED].includes(a.status)
      )
    ).length;
    const homeworkScores: number[] = [];
    for (const session of completedSessions) {
      const evaluation = session.report?.evaluations?.find((e) => String(e.studentId) === studentIdStr);
      if (evaluation && typeof evaluation.homework === 'number') homeworkScores.push(evaluation.homework);
    }
    const input: StudentEligibilityInput = {
      completedSessionsCount: completedSessions.length,
      attendedSessionsCount: attendedCount,
      homeworkScores,
      finalResult: student.finalResult ?? null,
      paymentStatus: student.paymentStatus ?? GroupPaymentStatus.UNPAID,
      hasOverdueCharges: false,
    };
    return evaluateEligibility(rules, input);
  }

  /** Gives the certificate its serial, verification link, QR code and template, and marks it issued. Does not save. */
  private async stamp(cert: Certificate, actor: AcademicsActor, issuedAt: Date) {
    const org = await this.orgModel.findById(cert.organizationId).lean().exec();
    const currentYear = new Date().getFullYear();
    const seq = await this.counterService.getNextSequence(cert.organizationId, currentYear);
    const verificationToken = crypto.randomBytes(16).toString('base64url');
    const template = await this.templates.resolve(String(cert.organizationId), {
      groupId: String(cert.groupId),
      programId: String(cert.programId),
      levelId: String(cert.levelId),
    });

    cert.status = CertificateStatus.ISSUED;
    cert.serial = formatCertificateSerial(org?.shortCode, currentYear, seq);
    cert.verificationToken = verificationToken;
    cert.issuedBy = oid(actor._id);
    cert.issuedAt = issuedAt;
    cert.qrCodeDataUrl = await QRCode.toDataURL(`${this.getBaseUrl()}/verify/${verificationToken}`, { margin: 1, width: 256 });
    cert.templateId = template._id === 'built-in' ? null : oid(String(template._id));
  }

  /**
   * The instructor gives a student a certificate of the chosen type: program, level or group. The name comes
   * from the student's account unless the instructor writes another; the date defaults to today; the
   * certificate is issued in the same step, so it can be printed straight away.
   *
   * The instructor decides: how the student did against the level's rules is recorded, not enforced.
   */
  async award(actor: AcademicsActor, dto: AwardCertificatePayload): Promise<Certificate> {
    const group = await this.groupModel
      .findOne({ _id: oid(dto.groupId), organizationId: oid(actor.organizationId), deletedAt: null })
      .lean()
      .exec();
    if (!group) throw new NotFoundException(CertificateErrors.CERTIFICATE_NOT_FOUND);

    const isTeacher = !!group.teacherId && String(group.teacherId) === actor._id;
    if (!isTeacher && !hasAnyRole(actor, GROUP_EDITOR_ROLES)) throw new ForbiddenException(CertificateErrors.NOT_GROUP_TEACHER);

    const member = group.students.find((s) => String(s.studentId) === dto.studentId);
    if (!member || member.status === GroupStudentStatus.WITHDRAWN) throw new BadRequestException(CertificateErrors.STUDENT_NOT_IN_GROUP);

    const ids = { groupId: String(group._id), programId: String(group.programId), levelId: String(group.levelId) };
    const scopeKey = certificateScopeKey(dto.type, ids);
    const existing = await this.certModel.findOne({ studentId: member.studentId, scopeKey });
    if (existing?.status === CertificateStatus.ISSUED) throw new ConflictException(CertificateErrors.CERTIFICATE_ALREADY_ISSUED);

    const [level, student, sessions] = await Promise.all([
      this.levelModel.findById(group.levelId).lean().exec(),
      this.userModel.findById(member.studentId).select('firstName lastName').lean().exec(),
      this.sessionModel.find({ groupId: group._id, status: SessionStatus.COMPLETED, deletedAt: null }).lean().exec(),
    ]);
    const accountName = `${student?.firstName ?? ''} ${student?.lastName ?? ''}`.trim() || 'Student';
    const nameAr = dto.nameAr ?? dto.nameEn ?? accountName;
    const nameEn = dto.nameEn ?? dto.nameAr ?? accountName;
    const now = new Date();

    const cert =
      existing ??
      new this.certModel({
        organizationId: group.organizationId,
        groupId: group._id,
        levelId: group.levelId,
        programId: group.programId,
        studentId: member.studentId,
        type: dto.type,
        scopeKey,
      });
    cert.eligibility = this.eligibilityFor(member, sessions, level?.certificateRules);
    cert.nameAr = nameAr;
    cert.nameEn = nameEn;
    cert.nameConfirmedBy = oid(actor._id);
    cert.nameConfirmedAt = now;
    await this.stamp(cert, actor, dto.issuedAt ? new Date(dto.issuedAt) : now);
    try {
      return await cert.save();
    } catch (error) {
      if ((error as { code?: number }).code === 11_000) throw new ConflictException(CertificateErrors.CERTIFICATE_ALREADY_EXISTS);
      throw error;
    }
  }

  /** What the client needs to draw and print an issued certificate. */
  async printData(actor: AcademicsActor, id: string): Promise<ICertificatePrintData> {
    const cert = await this.findById(actor, id);
    if (cert.status !== CertificateStatus.ISSUED) throw new BadRequestException(CertificateErrors.CERTIFICATE_NAME_NOT_CONFIRMED);
    const [program, level, group, org, template] = await Promise.all([
      this.programModel.findById(cert.programId).select('name').lean().exec(),
      this.levelModel.findById(cert.levelId).select('name').lean().exec(),
      this.groupModel.findById(cert.groupId).select('schedule').lean().exec(),
      this.orgModel.findById(cert.organizationId).select('name').lean().exec(),
      cert.templateId ? this.templates.findOne(String(cert.organizationId), cert.templateId) : this.templates.builtIn(),
    ]);
    return {
      certificate: cert.toObject() as unknown as ICertificatePrintData['certificate'],
      template: template as unknown as ICertificatePrintData['template'],
      templateFileUrl: template.fileKey ? await this.templates.fileUrl(template.fileKey) : null,
      signatureFileUrls: await this.templates.signatureUrls(template.layout),
      programName: program?.name ?? '',
      levelName: level?.name ?? '',
      // The program and level are printed next to it already, so only the weekly schedule is left.
      groupName: groupLabel({ schedule: group?.schedule }),
      organizationName: org?.name ?? '',
    };
  }

  /** The group's certificates by type, for the group's report. */
  async groupSummary(actor: AcademicsActor, groupId: string) {
    const group = await this.groupModel
      .findOne({ _id: oid(groupId), organizationId: oid(actor.organizationId), deletedAt: null })
      .select('teacherId students.studentId students.status')
      .lean()
      .exec();
    if (!group) throw new NotFoundException(CertificateErrors.CERTIFICATE_NOT_FOUND);
    const isTeacher = !!group.teacherId && String(group.teacherId) === actor._id;
    if (!isTeacher && !hasAnyRole(actor, GROUP_EDITOR_ROLES) && !this.isPrivilegedStaff(actor)) throw new ForbiddenException();

    const issued = await this.certModel
      .find({ groupId: group._id, status: CertificateStatus.ISSUED })
      .select('studentId type serial issuedAt')
      .lean()
      .exec();
    const byType = Object.fromEntries(Object.values(CertificateType).map((type) => [type, issued.filter((c) => c.type === type).length]));
    const holders = new Set(issued.map((c) => String(c.studentId)));
    const activeStudents = group.students.filter((s) => s.status === GroupStudentStatus.ACTIVE).length;
    return {
      issued: issued.length,
      byType,
      studentsWithCertificate: holders.size,
      activeStudents,
      certificates: issued.map((c) => ({ _id: c._id, studentId: c.studentId, type: c.type, serial: c.serial, issuedAt: c.issuedAt })),
    };
  }

  /**
   * Public lookup for certificate verification. Returns strictly sanitized data.
   */
  async verifyPublic(token: string): Promise<PublicCertificateVerification> {
    if (!token || typeof token !== 'string') {
      throw new NotFoundException(CertificateErrors.INVALID_VERIFICATION_TOKEN);
    }

    const cert = await this.certModel
      .findOne({
        verificationToken: token.trim(),
        status: CertificateStatus.ISSUED,
      })
      .lean()
      .exec();

    if (!cert) {
      throw new NotFoundException(CertificateErrors.INVALID_VERIFICATION_TOKEN);
    }

    const [program, level, org] = await Promise.all([
      this.programModel.findById(cert.programId).select('name').lean().exec(),
      this.levelModel.findById(cert.levelId).select('name').lean().exec(),
      this.orgModel.findById(cert.organizationId).select('name').lean().exec(),
    ]);

    return {
      studentNameAr: cert.nameAr,
      studentNameEn: cert.nameEn,
      // Certificates are issued per program now; the field keeps its name until the certificate rework.
      courseName: program?.name ?? '',
      levelName: level?.name ?? '',
      organizationName: org?.name ?? '',
      serial: cert.serial!,
      issuedAt: cert.issuedAt!,
    };
  }
}
