import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CustomComponentRenderMode, PageErrors, sanitizeCssString, sanitizeInlineHtml } from '@darnozom/shared-types';
import { CustomComponent, CustomComponentDocument } from '../entities/custom-component.entity';
import { CreateCustomComponentDto, UpdateCustomComponentDto } from '../dto/custom-component.dto';
import { trimChar } from 'src/utils/string-trim.utils';

function normalizeComponentSlug(raw: string): string {
  return trimChar(
    raw
      .trim()
      .toLowerCase()
      .replaceAll(/[^a-z0-9-]+/g, '-'),
    '-'
  );
}

@Injectable()
export class CustomComponentService {
  constructor(
    @InjectModel(CustomComponent.name)
    private readonly customComponentModel: Model<CustomComponentDocument>
  ) {}

  async create(organizationId: string, userId: string, dto: CreateCustomComponentDto) {
    const orgId = new Types.ObjectId(organizationId);
    const slug = normalizeComponentSlug(dto.slug || dto.name);

    const existing = await this.customComponentModel.findOne({ organizationId: orgId, slug }).select('_id').lean().exec();

    if (existing) {
      throw new ConflictException(PageErrors.CUSTOM_COMPONENT_SLUG_TAKEN);
    }

    const renderMode = dto.renderMode ?? CustomComponentRenderMode.INLINE_SANITIZED;
    const htmlTemplate = renderMode === CustomComponentRenderMode.INLINE_SANITIZED ? sanitizeInlineHtml(dto.htmlTemplate) : dto.htmlTemplate;
    const cssTemplate = sanitizeCssString(dto.cssTemplate ?? '');

    return this.customComponentModel.create({
      organizationId: orgId,
      createdBy: new Types.ObjectId(userId),
      name: dto.name.trim(),
      slug,
      category: dto.category?.trim() || 'Custom',
      description: dto.description?.trim() ?? '',
      renderMode,
      htmlTemplate,
      cssTemplate,
      fields: dto.fields ?? [],
      linkedAssetIds: (dto.linkedAssetIds ?? []).filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id)),
      iframeHeight: dto.iframeHeight ?? 420,
    });
  }

  async update(organizationId: string, dto: UpdateCustomComponentDto) {
    const orgId = new Types.ObjectId(organizationId);
    const current = await this.customComponentModel.findOne({ _id: new Types.ObjectId(dto.id), organizationId: orgId }).exec();

    if (!current) {
      throw new NotFoundException(PageErrors.CUSTOM_COMPONENT_NOT_FOUND);
    }

    const nextMode = dto.renderMode ?? current.renderMode;
    const rawHtml = dto.htmlTemplate ?? current.htmlTemplate;
    const nextHtml = nextMode === CustomComponentRenderMode.INLINE_SANITIZED ? sanitizeInlineHtml(rawHtml) : rawHtml;

    if (dto.name !== undefined) current.name = dto.name.trim();
    if (dto.category !== undefined) current.category = dto.category.trim() || 'Custom';
    if (dto.description !== undefined) current.description = dto.description.trim();
    current.renderMode = nextMode;
    current.htmlTemplate = nextHtml;
    if (dto.cssTemplate !== undefined) {
      current.cssTemplate = sanitizeCssString(dto.cssTemplate);
    }
    if (dto.fields !== undefined) {
      current.fields = dto.fields;
    }
    if (dto.iframeHeight !== undefined) {
      current.iframeHeight = dto.iframeHeight;
    }

    return current.save();
  }

  async listByOrganization(organizationId: string) {
    return (
      this.customComponentModel
        .find({ organizationId: new Types.ObjectId(organizationId) })
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
        .sort({ createdAt: -1 })
        .lean()
        .exec()
    );
  }

  async delete(organizationId: string, id: string) {
    const res = await this.customComponentModel
      .deleteOne({
        _id: new Types.ObjectId(id),
        organizationId: new Types.ObjectId(organizationId),
      })
      .exec();

    if (!res.deletedCount) {
      throw new NotFoundException(PageErrors.CUSTOM_COMPONENT_NOT_FOUND);
    }
    return { success: true, deletedId: id };
  }
}
