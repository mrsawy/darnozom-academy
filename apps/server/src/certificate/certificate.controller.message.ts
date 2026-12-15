import { Controller } from '@nestjs/common';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { Actions, Subjects } from '@darnozom/shared-types';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { actorFromContext } from 'src/academics/common/actor';
import { CertificateService } from './services/certificate.service';
import { CertificateTemplateService } from './services/certificate-template.service';
import { CertificateTemplateIdPayload, ResolveCertificateTemplatePayload, SetCertificateTemplatePayload } from './dto/certificate-template.dto';
import {
  AwardCertificatePayload,
  CertificateIdPayload,
  EvaluateGroupCertificatesPayload,
  GetCertificatesPayload,
  UpdateCertificateNamePayload,
  VerifyCertificatePayload,
} from './dto/certificate.dto';

@Controller()
@ApplyRpcErrorHandling
export class CertificateControllerMessage {
  constructor(
    private readonly certificateService: CertificateService,
    private readonly templates: CertificateTemplateService
  ) {}

  /** The instructor (or an editor) gives a student a program, level or group certificate. The service checks who. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.award')
  award(@Payload(new RpcValidationPipe()) payload: AwardCertificatePayload, @Ctx() context: IUserContext) {
    return this.certificateService.award(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.print')
  print(@Payload(new RpcValidationPipe()) payload: CertificateIdPayload, @Ctx() context: IUserContext) {
    return this.certificateService.printData(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.groupSummary')
  groupSummary(@Payload(new RpcValidationPipe()) payload: EvaluateGroupCertificatesPayload, @Ctx() context: IUserContext) {
    return this.certificateService.groupSummary(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.templates.list')
  listTemplates(@Ctx() context: IUserContext) {
    return this.templates.findAll(actorFromContext(context));
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.templates.resolve')
  resolveTemplate(@Payload(new RpcValidationPipe()) payload: ResolveCertificateTemplatePayload, @Ctx() context: IUserContext) {
    return this.templates.resolveForGroup(actorFromContext(context), payload.groupId);
  }

  /** Sets a scope's template. The service checks the scope: the system default is the platform's, a group's its teacher's. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.templates.set')
  setTemplate(@Payload(new RpcValidationPipe()) payload: SetCertificateTemplatePayload, @Ctx() context: IUserContext) {
    return this.templates.set(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.templates.remove')
  removeTemplate(@Payload(new RpcValidationPipe()) payload: CertificateTemplateIdPayload, @Ctx() context: IUserContext) {
    return this.templates.remove(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('certificates.evaluate')
  evaluate(@Payload(new RpcValidationPipe()) payload: EvaluateGroupCertificatesPayload, @Ctx() context: IUserContext) {
    return this.certificateService.evaluateGroup(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.list')
  list(@Payload(new RpcValidationPipe()) payload: GetCertificatesPayload, @Ctx() context: IUserContext) {
    return this.certificateService.find(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.findOne')
  findOne(@Payload(new RpcValidationPipe()) payload: CertificateIdPayload, @Ctx() context: IUserContext) {
    return this.certificateService.findById(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.updateName')
  updateName(@Payload(new RpcValidationPipe()) payload: UpdateCertificateNamePayload, @Ctx() context: IUserContext) {
    return this.certificateService.updateName(actorFromContext(context), payload.id, {
      nameAr: payload.nameAr,
      nameEn: payload.nameEn,
    });
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.CERTIFICATE })
  @MessagePattern('certificates.confirmName')
  confirmName(@Payload(new RpcValidationPipe()) payload: CertificateIdPayload, @Ctx() context: IUserContext) {
    return this.certificateService.confirmName(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('certificates.issue')
  issue(@Payload(new RpcValidationPipe()) payload: CertificateIdPayload, @Ctx() context: IUserContext) {
    return this.certificateService.issueCertificate(actorFromContext(context), payload.id);
  }

  @MessagePattern('certificates.verifyPublic')
  verifyPublic(@Payload(new RpcValidationPipe()) payload: VerifyCertificatePayload) {
    return this.certificateService.verifyPublic(payload.token);
  }
}
