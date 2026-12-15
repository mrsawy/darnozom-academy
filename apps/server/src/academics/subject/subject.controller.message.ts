import { Controller } from '@nestjs/common';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { Actions, Subjects } from '@darnozom/shared-types';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { actorFromContext } from '../common/actor';
import { IdPayload } from '../common/payloads';
import { CreateSubjectDto, UpdateSubjectPayload } from './dto/subject.dto';
import { SubjectService } from './subject.service';

/** Subjects are part of the program catalog, so they share the PROGRAM permissions. */
@Controller()
@ApplyRpcErrorHandling
export class SubjectControllerMessage {
  constructor(private readonly subjects: SubjectService) {}

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.PROGRAM })
  @MessagePattern('academics.subjects.findAll')
  findAll(@Ctx() context: IUserContext) {
    return this.subjects.findAll(actorFromContext(context));
  }

  @RequirePermissionsGuard({ action: Actions.CREATE, subject: Subjects.PROGRAM })
  @MessagePattern('academics.subjects.create')
  create(@Payload(new RpcValidationPipe()) payload: CreateSubjectDto, @Ctx() context: IUserContext) {
    return this.subjects.create(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.PROGRAM })
  @MessagePattern('academics.subjects.update')
  update(@Payload(new RpcValidationPipe()) payload: UpdateSubjectPayload, @Ctx() context: IUserContext) {
    return this.subjects.update(actorFromContext(context), payload.id, payload.data);
  }

  @RequirePermissionsGuard({ action: Actions.DELETE, subject: Subjects.PROGRAM })
  @MessagePattern('academics.subjects.delete')
  remove(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.subjects.remove(actorFromContext(context), payload.id);
  }
}
