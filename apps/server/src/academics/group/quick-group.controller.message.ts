import { Controller, ForbiddenException } from '@nestjs/common';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { Actions, Subjects } from '@darnozom/shared-types';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { actorFromContext } from '../common/actor';
import { QuickGroupDto } from './dto/quick-group.dto';
import { QuickGroupService } from './quick-group.service';

@Controller()
@ApplyRpcErrorHandling
export class QuickGroupControllerMessage {
  constructor(private readonly quickGroups: QuickGroupService) {}

  @RequirePermissionsGuard(
    { action: Actions.READ, subject: Subjects.PROGRAM },
    { action: Actions.READ, subject: Subjects.LEVEL },
    { action: Actions.CREATE, subject: Subjects.GROUP }
  )
  @MessagePattern('academics.groups.quickCreate')
  create(@Payload(new RpcValidationPipe()) dto: QuickGroupDto, @Ctx() context: IUserContext) {
    const ability = context.userAbility;
    if (
      (!dto.programId && !ability?.can(Actions.CREATE, Subjects.PROGRAM)) ||
      (!dto.levelId && !ability?.can(Actions.CREATE, Subjects.LEVEL)) ||
      (!!dto.courseName && !ability?.can(Actions.CREATE, Subjects.PROGRAM))
    ) {
      throw new ForbiddenException();
    }
    return this.quickGroups.create(actorFromContext(context), dto);
  }
}
