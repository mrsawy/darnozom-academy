import { Controller } from '@nestjs/common';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { Actions, Subjects } from '@darnozom/shared-types';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { actorFromContext } from '../common/actor';
import { GroupImportDto, GroupWorkbookImportDto, GroupWorkbookImportStatusDto, QueueGroupWorkbookImportDto } from './dto/group-import.dto';
import { GroupImportJobs } from './group-import.queue';
import { GroupImportService } from './group-import.service';

function RequireGroupImportPermissions() {
  return RequirePermissionsGuard(
    { action: Actions.CREATE, subject: Subjects.PROGRAM },
    { action: Actions.UPDATE, subject: Subjects.PROGRAM },
    { action: Actions.CREATE, subject: Subjects.LEVEL },
    { action: Actions.CREATE, subject: Subjects.GROUP },
    { action: Actions.UPDATE, subject: Subjects.GROUP },
    { action: Actions.CREATE, subject: Subjects.SESSION },
    { action: Actions.CREATE, subject: Subjects.USER },
    { action: Actions.UPDATE, subject: Subjects.USER }
  );
}

@Controller()
@ApplyRpcErrorHandling
export class GroupImportControllerMessage {
  constructor(
    private readonly imports: GroupImportService,
    private readonly jobs: GroupImportJobs
  ) {}

  @RequireGroupImportPermissions()
  @MessagePattern('academics.groups.import')
  create(@Payload(new RpcValidationPipe()) dto: GroupImportDto, @Ctx() context: IUserContext) {
    return this.imports.create(actorFromContext(context), dto);
  }

  @RequireGroupImportPermissions()
  @MessagePattern('academics.groups.importWorkbook')
  createWorkbook(@Payload(new RpcValidationPipe()) dto: GroupWorkbookImportDto, @Ctx() context: IUserContext) {
    return this.imports.createWorkbook(actorFromContext(context), dto);
  }

  @RequireGroupImportPermissions()
  @MessagePattern('academics.groups.queueWorkbook')
  queueWorkbook(@Payload(new RpcValidationPipe()) dto: QueueGroupWorkbookImportDto, @Ctx() context: IUserContext) {
    return this.jobs.start(actorFromContext(context), dto);
  }

  @RequireGroupImportPermissions()
  @MessagePattern('academics.groups.workbookStatus')
  workbookStatus(@Payload(new RpcValidationPipe()) dto: GroupWorkbookImportStatusDto, @Ctx() context: IUserContext) {
    return this.jobs.status(actorFromContext(context), dto.requestId);
  }
}
