import { Controller } from '@nestjs/common';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { Actions, Subjects } from '@darnozom/shared-types';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { actorFromContext } from '../common/actor';
import { IdPayload } from '../common/payloads';
import {
  CreateTrainingCourseDto,
  FindTrainingCoursesPayload,
  ReorderTrainingCoursesPayload,
  UpdateTrainingCoursePayload,
} from './dto/training-course.dto';
import { TrainingCourseService } from './training-course.service';

/** Courses are part of the program catalog, so they share the PROGRAM permissions. */
@Controller()
@ApplyRpcErrorHandling
export class TrainingCourseControllerMessage {
  constructor(private readonly courses: TrainingCourseService) {}

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.PROGRAM })
  @MessagePattern('academics.courses.findAll')
  findAll(@Payload(new RpcValidationPipe()) payload: FindTrainingCoursesPayload, @Ctx() context: IUserContext) {
    return this.courses.findAll(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.PROGRAM })
  @MessagePattern('academics.courses.findOne')
  findOne(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.courses.findOne(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.CREATE, subject: Subjects.PROGRAM })
  @MessagePattern('academics.courses.create')
  create(@Payload(new RpcValidationPipe()) payload: CreateTrainingCourseDto, @Ctx() context: IUserContext) {
    return this.courses.create(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.PROGRAM })
  @MessagePattern('academics.courses.update')
  update(@Payload(new RpcValidationPipe()) payload: UpdateTrainingCoursePayload, @Ctx() context: IUserContext) {
    return this.courses.update(actorFromContext(context), payload.id, payload.data);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.PROGRAM })
  @MessagePattern('academics.courses.reorder')
  reorder(@Payload(new RpcValidationPipe()) payload: ReorderTrainingCoursesPayload, @Ctx() context: IUserContext) {
    return this.courses.reorder(actorFromContext(context), payload.programId, payload.levelId, payload.courseIds);
  }

  @RequirePermissionsGuard({ action: Actions.DELETE, subject: Subjects.PROGRAM })
  @MessagePattern('academics.courses.delete')
  remove(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.courses.remove(actorFromContext(context), payload.id);
  }
}
