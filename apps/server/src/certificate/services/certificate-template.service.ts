import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CertificateErrors, CertificateTemplateScope, GROUP_EDITOR_ROLES, hasAnyRole, ICertificateTemplate, Roles } from '@darnozom/shared-types';
import { AcademicsActor } from 'src/academics/common/actor';
import { Group } from 'src/academics/group/entities/group.entity';
import { Level } from 'src/academics/level/entities/level.entity';
import { Program } from 'src/academics/program/entities/program.entity';
import { FileService } from 'src/file/file.service';
import { CertificateTemplate } from '../entities/certificate-template.entity';
import { BUILT_IN_LAYOUT, BUILT_IN_ORIENTATION, pickTemplate, TemplateContext } from '../domain/certificate-template';
import { SetCertificateTemplatePayload } from '../dto/certificate-template.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const PLATFORM_ROLES = [Roles.SUPER_ADMIN, Roles.PLATFORM_ADMIN];

/** The plain design used when no template exists at any level. Never stored. */
export const BUILT_IN_TEMPLATE: ICertificateTemplate = {
  _id: 'built-in',
  organizationId: null,
  scope: CertificateTemplateScope.SYSTEM,
  name: 'Built-in',
  fileKey: null,
  orientation: BUILT_IN_ORIENTATION,
  layout: BUILT_IN_LAYOUT,
};

type TemplateLean = CertificateTemplate & { _id: Types.ObjectId };

@Injectable()
export class CertificateTemplateService {
  constructor(
    @InjectModel(CertificateTemplate.name) private readonly templateModel: Model<CertificateTemplate>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(Level.name) private readonly levelModel: Model<Level>,
    @InjectModel(Program.name) private readonly programModel: Model<Program>,
    private readonly files: FileService
  ) {}

  /** The current templates the organization can see: its own and the system default. */
  async findAll(actor: AcademicsActor): Promise<TemplateLean[]> {
    return this.currentFor(actor.organizationId);
  }

  private currentFor(organizationId: string): Promise<TemplateLean[]> {
    const owners: (Types.ObjectId | null)[] = [null];
    if (organizationId) owners.push(oid(organizationId));
    return this.templateModel
      .find({ organizationId: { $in: owners }, supersededAt: null })
      .lean<TemplateLean[]>()
      .exec();
  }

  /** A template by id, including one since replaced: certificates issued with it keep using it. */
  async findOne(organizationId: string, id: string | Types.ObjectId): Promise<TemplateLean> {
    const owners: (Types.ObjectId | null)[] = [null];
    if (organizationId) owners.push(oid(organizationId));
    const template = await this.templateModel
      .findOne({ _id: oid(id), organizationId: { $in: owners } })
      .lean<TemplateLean>()
      .exec();
    if (!template) throw new NotFoundException(CertificateErrors.CERTIFICATE_TEMPLATE_NOT_FOUND);
    return template;
  }

  builtIn() {
    return BUILT_IN_TEMPLATE;
  }

  /** A link to the uploaded background image. */
  fileUrl(fileKey: string): Promise<string> {
    return this.files.getFileUrl(fileKey);
  }

  /** Links to the layout's signature images, in order; null where the file is gone. */
  async signatureUrls(layout: ICertificateTemplate['layout']): Promise<(string | null)[]> {
    return Promise.all((layout.signatures ?? []).map((signature) => this.files.getFileUrl(signature.fileKey).catch(() => null)));
  }

  /** The template that applies to a group's certificates, or the built-in design when none was uploaded. */
  async resolve(organizationId: string, context: TemplateContext): Promise<ICertificateTemplate | TemplateLean> {
    return pickTemplate(await this.currentFor(organizationId), context) ?? BUILT_IN_TEMPLATE;
  }

  async resolveForGroup(actor: AcademicsActor, groupId: string) {
    const group = await this.loadGroup(actor, groupId);
    return this.resolve(actor.organizationId, { groupId, programId: String(group.programId), levelId: String(group.levelId) });
  }

  /** Sets the scope's template, superseding the one it had. */
  async set(actor: AcademicsActor, dto: SetCertificateTemplatePayload): Promise<TemplateLean> {
    const scope = dto.scope;
    const ids = {
      programId: scope === CertificateTemplateScope.PROGRAM || scope === CertificateTemplateScope.LEVEL ? dto.programId : undefined,
      levelId: scope === CertificateTemplateScope.LEVEL ? dto.levelId : undefined,
      groupId: scope === CertificateTemplateScope.GROUP ? dto.groupId : undefined,
    };
    await this.assertMayManage(actor, scope, ids.groupId);
    const organizationId = scope === CertificateTemplateScope.SYSTEM ? null : oid(actor.organizationId);
    await this.assertReferences(actor, ids);
    if (dto.fileKey && !(await this.files.fileExists(dto.fileKey))) {
      throw new BadRequestException(CertificateErrors.CERTIFICATE_TEMPLATE_FILE_INVALID);
    }

    for (const signature of dto.layout.signatures ?? []) {
      if (!(await this.files.fileExists(signature.fileKey))) {
        throw new BadRequestException(CertificateErrors.CERTIFICATE_TEMPLATE_FILE_INVALID);
      }
    }

    const where = {
      organizationId,
      scope,
      programId: ids.programId ? oid(ids.programId) : null,
      levelId: ids.levelId ? oid(ids.levelId) : null,
      groupId: ids.groupId ? oid(ids.groupId) : null,
    };
    const created = await this.templateModel.create({
      ...where,
      name: dto.name,
      fileKey: dto.fileKey ?? null,
      orientation: dto.orientation,
      layout: { ...dto.layout, serial: dto.layout.serial ?? null, qr: dto.layout.qr ?? null },
      createdBy: oid(actor._id),
    });
    await this.templateModel.updateMany({ ...where, supersededAt: null, _id: { $ne: created._id } }, { $set: { supersededAt: new Date() } }).exec();
    return created.toObject() as TemplateLean;
  }

  /** Removes the scope's template: its certificates fall back to the next scope up. */
  async remove(actor: AcademicsActor, id: string): Promise<{ removed: true }> {
    const template = await this.findOne(actor.organizationId, id);
    if (template.supersededAt) throw new NotFoundException(CertificateErrors.CERTIFICATE_TEMPLATE_NOT_FOUND);
    await this.assertMayManage(actor, template.scope, template.groupId ? String(template.groupId) : undefined);
    await this.templateModel.updateOne({ _id: template._id }, { $set: { supersededAt: new Date() } }).exec();
    return { removed: true };
  }

  /** The system default is the platform's; a group's template its teacher's too; the rest the organization's editors'. */
  private async assertMayManage(actor: AcademicsActor, scope: CertificateTemplateScope, groupId?: string) {
    if (scope === CertificateTemplateScope.SYSTEM) {
      if (!hasAnyRole(actor, PLATFORM_ROLES)) throw new ForbiddenException(CertificateErrors.CERTIFICATE_TEMPLATE_ACCESS_DENIED);
      return;
    }
    if (!actor.organizationId) throw new ForbiddenException(CertificateErrors.CERTIFICATE_TEMPLATE_ACCESS_DENIED);
    if (hasAnyRole(actor, GROUP_EDITOR_ROLES)) return;
    if (scope === CertificateTemplateScope.GROUP && groupId) {
      const group = await this.loadGroup(actor, groupId);
      if (group.teacherId && String(group.teacherId) === actor._id) return;
    }
    throw new ForbiddenException(CertificateErrors.CERTIFICATE_TEMPLATE_ACCESS_DENIED);
  }

  private async loadGroup(actor: AcademicsActor, groupId: string) {
    const group = await this.groupModel
      .findOne({ _id: oid(groupId), organizationId: oid(actor.organizationId), deletedAt: null })
      .select('programId levelId teacherId')
      .lean()
      .exec();
    if (!group) throw new NotFoundException(CertificateErrors.CERTIFICATE_TEMPLATE_SCOPE_INVALID);
    return group;
  }

  private async assertReferences(actor: AcademicsActor, ids: { programId?: string; levelId?: string; groupId?: string }) {
    const organizationId = actor.organizationId ? oid(actor.organizationId) : undefined;
    const checks: Promise<unknown>[] = [];
    if (ids.programId) checks.push(this.programModel.exists({ _id: oid(ids.programId), organizationId, deletedAt: null }).exec());
    if (ids.levelId) checks.push(this.levelModel.exists({ _id: oid(ids.levelId), organizationId, deletedAt: null }).exec());
    if (ids.groupId) checks.push(this.groupModel.exists({ _id: oid(ids.groupId), organizationId, deletedAt: null }).exec());
    if ((await Promise.all(checks)).some((found) => !found)) {
      throw new NotFoundException(CertificateErrors.CERTIFICATE_TEMPLATE_SCOPE_INVALID);
    }
  }
}
