import { Controller } from '@nestjs/common';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { Actions, Subjects } from '@darnozom/shared-types';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { actorFromContext } from '../common/actor';
import { IdPayload } from '../common/payloads';
import { FindTasksPayload, GroupTasksPayload, MyWorkItemsPayload } from './dto/task.dto';
import { MyWorkService } from './my-work.service';
import { TaskService } from './task.service';

@Controller()
@ApplyRpcErrorHandling
export class TaskControllerMessage {
  constructor(
    private readonly tasks: TaskService,
    private readonly myWork: MyWorkService
  ) {}

  /**
   * The live to-do list of the caller as instructor, supervisor and/or student. READ SESSION is the guard because every
   * one of those roles holds it; what each list contains is scoped in the service to the caller's own sessions and groups.
   */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.tasks.myWork')
  listMyWork(@Ctx() context: IUserContext) {
    return this.myWork.build(actorFromContext(context));
  }

  /** Hides tasks from the caller's own list. Only the caller's view changes; the work behind a task is untouched. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.tasks.myWork.hide')
  hideMyWork(@Payload(new RpcValidationPipe()) payload: MyWorkItemsPayload, @Ctx() context: IUserContext) {
    return this.myWork.hide(actorFromContext(context), payload.itemIds);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.tasks.myWork.unhide')
  unhideMyWork(@Payload(new RpcValidationPipe()) payload: MyWorkItemsPayload, @Ctx() context: IUserContext) {
    return this.myWork.unhide(actorFromContext(context), payload.itemIds);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.TASK })
  @MessagePattern('academics.tasks.listMine')
  listMine(@Payload(new RpcValidationPipe()) payload: FindTasksPayload, @Ctx() context: IUserContext) {
    return this.tasks.findMine(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.TASK })
  @MessagePattern('academics.tasks.listForGroup')
  listForGroup(@Payload(new RpcValidationPipe()) payload: GroupTasksPayload, @Ctx() context: IUserContext) {
    return this.tasks.findForGroup(actorFromContext(context), payload.groupId);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.TASK })
  @MessagePattern('academics.tasks.markDone')
  markDone(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.tasks.markDone(actorFromContext(context), payload.id);
  }
}
