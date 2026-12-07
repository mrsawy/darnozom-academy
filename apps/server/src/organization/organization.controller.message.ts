import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { OrganizationService } from './organization.service';
import { CustomDomainService } from './services/custom-domain.service';
import { Controller } from '@nestjs/common';
import mongoose from 'mongoose';
import { Organization } from './entities/organization.entity';
import { Actions, Subjects } from '@darnozom/shared-types';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { actorFromContext } from 'src/academics/common/actor';
import { UpdateOrganizationSettingsDto } from './dto/update-organization-settings.dto';
import {
  CustomDomainHostnameDto,
  ResolveCustomDomainDto,
  SetCustomDomainDto,
  SetCustomDomainHomePageDto,
  UpdateSeoFilesDto,
  GetSeoFileDto,
} from './dto/custom-domain.dto';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';

@ApplyRpcErrorHandling
@Controller()
export class OrganizationControllerMessage {
  constructor(
    private readonly organizationService: OrganizationService,
    private readonly customDomainService: CustomDomainService
  ) {}

  @MessagePattern('organization.findOne')
  findOne(@Payload() payload: mongoose.RootFilterQuery<Organization>) {
    for (const key in payload) {
      if (mongoose.Types.ObjectId.isValid(payload[key] as string)) {
        payload[key] = new mongoose.Types.ObjectId(payload[key] as string);
      }
    }
    return this.organizationService.filterOne(payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SETTING })
  @MessagePattern('organization.settings.get')
  getSettings(@Ctx() context: IUserContext) {
    return this.organizationService.getSettings(actorFromContext(context).organizationId);
  }

  @RequirePermissionsGuard({ action: Actions.MANAGE, subject: Subjects.SETTING })
  @MessagePattern('organization.settings.update')
  updateSettings(@Payload(new RpcValidationPipe()) payload: UpdateOrganizationSettingsDto, @Ctx() context: IUserContext) {
    return this.organizationService.updateSettings(actorFromContext(context).organizationId, payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SETTING })
  @MessagePattern('organization.domain.get')
  getDomainSettings(@Ctx() context: IUserContext) {
    return this.customDomainService.getSettings(actorFromContext(context).organizationId);
  }

  @RequirePermissionsGuard({ action: Actions.MANAGE, subject: Subjects.SETTING })
  @MessagePattern('organization.domain.add')
  addDomain(@Payload(new RpcValidationPipe()) payload: SetCustomDomainDto, @Ctx() context: IUserContext) {
    return this.customDomainService.addCustomDomain(actorFromContext(context).organizationId, payload.hostname);
  }

  @RequirePermissionsGuard({ action: Actions.MANAGE, subject: Subjects.SETTING })
  @MessagePattern('organization.domain.verify')
  verifyDomain(@Payload(new RpcValidationPipe()) payload: CustomDomainHostnameDto, @Ctx() context: IUserContext) {
    return this.customDomainService.verifyCustomDomain(actorFromContext(context).organizationId, payload.hostname);
  }

  @RequirePermissionsGuard({ action: Actions.MANAGE, subject: Subjects.SETTING })
  @MessagePattern('organization.domain.remove')
  removeDomain(@Payload(new RpcValidationPipe()) payload: CustomDomainHostnameDto, @Ctx() context: IUserContext) {
    return this.customDomainService.removeCustomDomain(actorFromContext(context).organizationId, payload.hostname);
  }

  @RequirePermissionsGuard({ action: Actions.MANAGE, subject: Subjects.SETTING })
  @MessagePattern('organization.domain.setHomePage')
  setDomainHomePage(
    @Payload(new RpcValidationPipe()) payload: SetCustomDomainHomePageDto,
    @Ctx() context: IUserContext
  ) {
    return this.customDomainService.setHomePageSlug(
      actorFromContext(context).organizationId,
      payload.hostname,
      payload.homePageSlug
    );
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SETTING })
  @MessagePattern('organization.seoFiles.get')
  getSeoFiles(@Ctx() context: IUserContext) {
    return this.customDomainService.getSeoFiles(actorFromContext(context).organizationId);
  }

  @RequirePermissionsGuard({ action: Actions.MANAGE, subject: Subjects.SETTING })
  @MessagePattern('organization.seoFiles.update')
  updateSeoFiles(@Payload(new RpcValidationPipe()) payload: UpdateSeoFilesDto, @Ctx() context: IUserContext) {
    return this.customDomainService.updateSeoFiles(actorFromContext(context).organizationId, payload);
  }

  /** Unauthenticated lookup used by the proxy to serve robots.txt / sitemap.xml on custom domains. */
  @MessagePattern('organization.seoFiles.byHost')
  getSeoFileByHost(@Payload(new RpcValidationPipe()) payload: GetSeoFileDto) {
    return this.customDomainService.getSeoFileByHostname(payload.hostname, payload.file);
  }

  /** Unauthenticated lookup used by Next.js host-rewriting middleware. */
  @MessagePattern('organization.domain.resolve')
  resolveDomain(@Payload() payload: ResolveCustomDomainDto) {
    return this.customDomainService.resolveByHostname(payload?.hostname ?? '');
  }
}
