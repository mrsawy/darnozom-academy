import { BadRequestException, Controller, NotFoundException, UseGuards } from '@nestjs/common';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { PageService } from './page.service';
import { PageAssetService } from './services/page-asset.service';
import { CustomComponentService } from './services/custom-component.service';
import { CreatePageDto } from './dto/create-page.dto';
import { UpdatePageDto } from './dto/update-page.dto';
import { RegisterPageAssetDto, RequestPageAssetUploadUrlDto } from './dto/page-asset.dto';
import { CreateCustomComponentDto, UpdateCustomComponentDto } from './dto/custom-component.dto';
import { AuthGuard } from 'src/auth/guards/auth.guard';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import mongoose, { PaginateOptions, Types } from 'mongoose';
import { Page } from './entities/page.entity';
import { convertObjectValuesToObjectId } from 'src/utils/ObjectId.utils';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { Actions, PageAssetKind, PageErrors, Subjects, UserErrors } from '@darnozom/shared-types';
import { CheckSubscriptionLimit } from 'src/subscription/decorators/check-subscription-limit.decorator';
import { SubscriptionService } from 'src/subscription/services/subscription.service';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';

@ApplyRpcErrorHandling
@Controller()
export class PageControllerMessage {
  constructor(
    private readonly pageService: PageService,
    private readonly pageAssetService: PageAssetService,
    private readonly customComponentService: CustomComponentService,
    private readonly subscriptionService: SubscriptionService
  ) {}

  @RequirePermissionsGuard({ action: Actions.CREATE, subject: Subjects.PAGE })
  @CheckSubscriptionLimit('pagesPerSubscription')
  @MessagePattern('pages.createPage')
  async create(@Payload() createPageDto: CreatePageDto, @Ctx() context: IUserContext) {
    if (!context.userPayload.organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    const organizationId = context.userPayload.organizationId.toString();
    const createdPage = await this.pageService.create({
      ...createPageDto,
      userId: new Types.ObjectId(context.userPayload._id.toString()),
      organizationId: new Types.ObjectId(context.userPayload.organizationId),
    });
    await this.subscriptionService.incrementUsage(organizationId, 'pagesUsed');
    return createdPage;
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.PAGE })
  @UseGuards(AuthGuard)
  @MessagePattern('pages.findAllPages')
  async findAll(@Ctx() context: IUserContext, @Payload() payload: { options: PaginateOptions }) {
    return await this.pageService.findAll({
      filters: {
        organizationId: new Types.ObjectId(context.userPayload.organizationId),
      },
      // The list never needs the (large) Puck document; sending it for every page exceeds the NATS payload limit.
      options: { ...payload.options, select: '-pageData' },
    });
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.PAGE })
  @MessagePattern('pages.findOnePage')
  async findOne(@Payload() payload: mongoose.RootFilterQuery<Page> & { authorization?: string }, @Ctx() context: IUserContext) {
    // Strip transport-only fields (authorization token) before building the Mongo filter.
    const { authorization: _authorization, ...rawFilters } = payload;
    const filters = convertObjectValuesToObjectId(rawFilters) as mongoose.FilterQuery<Page>;
    // Scope lookups to the caller's organization so a slug cannot leak across tenants.
    if (context.userPayload.organizationId) {
      filters.organizationId = new Types.ObjectId(context.userPayload.organizationId);
    }
    const response = await this.pageService.findOne(filters);
    if (!response) throw new NotFoundException(PageErrors.PAGE_NOT_FOUND);
    return response;
  }

  /** No auth — for public `/x/[org]/[page]` views. Always enforces `published: true` server-side. */
  @MessagePattern('pages.findPublishedPage')
  async findPublishedPage(@Payload() payload: { organizationId: string; slug: string }) {
    const organizationId = new Types.ObjectId(payload.organizationId);
    const pageSlug = payload.slug.trim().toLowerCase();
    const response = await this.pageService.findOnePublishedForOrganization(organizationId, pageSlug);
    if (!response) throw new NotFoundException(PageErrors.PAGE_NOT_FOUND);
    return response;
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.PAGE })
  @MessagePattern('pages.updatePage')
  async update(@Payload() updatePageDto: UpdatePageDto, @Ctx() context: IUserContext) {
    const filters: mongoose.FilterQuery<Page> = { slug: updatePageDto.slug };
    if (context?.userPayload?.organizationId) {
      filters.organizationId = new Types.ObjectId(context.userPayload.organizationId);
    }
    return await this.pageService.update({
      filters,
      updatePageDto,
    });
  }

  @RequirePermissionsGuard({ action: Actions.DELETE, subject: Subjects.PAGE })
  @UseGuards(AuthGuard)
  @MessagePattern('pages.deletePage')
  async delete(
    @Payload() payload: { _id?: string; slug?: string; authorization?: string },
    @Ctx() context: IUserContext
  ) {
    // Only identify the page by _id / slug: transport fields such as `authorization` must not reach the filter.
    if (!payload?._id && !payload?.slug) {
      throw new BadRequestException("Couldn't find page to delete");
    }
    const filters = convertObjectValuesToObjectId({
      ...(payload._id ? { _id: payload._id } : {}),
      ...(payload.slug ? { slug: payload.slug } : {}),
      organizationId: new Types.ObjectId(context.userPayload.organizationId),
    }) as mongoose.FilterQuery<Page>;
    return await this.pageService.delete(filters);
  }

  // ── Page Assets (Files, HTML, Images, PDFs) ─────────────────────────

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.PAGE })
  @MessagePattern('pages.assets.uploadUrl')
  async getAssetUploadUrl(
    @Payload(new RpcValidationPipe()) dto: RequestPageAssetUploadUrlDto,
    @Ctx() context: IUserContext
  ) {
    if (!context.userPayload.organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    return this.pageAssetService.generateUploadUrl(
      context.userPayload.organizationId.toString(),
      context.userPayload.username || 'academy',
      dto
    );
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.PAGE })
  @MessagePattern('pages.assets.register')
  async registerAsset(
    @Payload(new RpcValidationPipe()) dto: RegisterPageAssetDto,
    @Ctx() context: IUserContext
  ) {
    if (!context.userPayload.organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    return this.pageAssetService.registerAsset(
      context.userPayload.organizationId.toString(),
      context.userPayload._id.toString(),
      dto
    );
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.PAGE })
  @MessagePattern('pages.assets.list')
  async listAssets(
    @Payload() payload: { kind?: PageAssetKind; options?: PaginateOptions },
    @Ctx() context: IUserContext
  ) {
    if (!context.userPayload.organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    return this.pageAssetService.listAssets(
      context.userPayload.organizationId.toString(),
      payload?.kind,
      payload?.options
    );
  }

  @RequirePermissionsGuard({ action: Actions.DELETE, subject: Subjects.PAGE })
  @MessagePattern('pages.assets.delete')
  async deleteAsset(@Payload() payload: { id: string }, @Ctx() context: IUserContext) {
    if (!context.userPayload.organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    return this.pageAssetService.deleteAsset(
      context.userPayload.organizationId.toString(),
      payload.id
    );
  }

  // ── Reusable Parameterized Custom Puck Components ───────────────────

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.PAGE })
  @MessagePattern('pages.customComponents.create')
  async createCustomComponent(
    @Payload(new RpcValidationPipe()) dto: CreateCustomComponentDto,
    @Ctx() context: IUserContext
  ) {
    if (!context.userPayload.organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    return this.customComponentService.create(
      context.userPayload.organizationId.toString(),
      context.userPayload._id.toString(),
      dto
    );
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.PAGE })
  @MessagePattern('pages.customComponents.update')
  async updateCustomComponent(
    @Payload(new RpcValidationPipe()) dto: UpdateCustomComponentDto,
    @Ctx() context: IUserContext
  ) {
    if (!context.userPayload.organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    return this.customComponentService.update(
      context.userPayload.organizationId.toString(),
      dto
    );
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.PAGE })
  @MessagePattern('pages.customComponents.list')
  async listCustomComponents(@Ctx() context: IUserContext) {
    if (!context.userPayload.organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    return this.customComponentService.listByOrganization(
      context.userPayload.organizationId.toString()
    );
  }

  @RequirePermissionsGuard({ action: Actions.DELETE, subject: Subjects.PAGE })
  @MessagePattern('pages.customComponents.delete')
  async deleteCustomComponent(@Payload() payload: { id: string }, @Ctx() context: IUserContext) {
    if (!context.userPayload.organizationId) {
      throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    }
    return this.customComponentService.delete(
      context.userPayload.organizationId.toString(),
      payload.id
    );
  }

  /** Unauthenticated: loads custom component definitions needed to render published academy pages. */
  @MessagePattern('pages.customComponents.listPublic')
  async listPublicCustomComponents(@Payload() payload: { organizationId: string }) {
    if (!payload?.organizationId || !Types.ObjectId.isValid(payload.organizationId)) {
      return [];
    }
    return this.customComponentService.listByOrganization(payload.organizationId);
  }
}
