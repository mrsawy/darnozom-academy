import { IsBoolean, IsEnum, IsMongoId, IsOptional } from 'class-validator';
import { TaskStatus } from '@darnozom/shared-types';

export class FindTasksPayload {
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @IsOptional()
  @IsMongoId()
  groupId?: string;

  /** Only open tasks whose due date has passed. */
  @IsOptional()
  @IsBoolean()
  overdue?: boolean;
}

export class GroupTasksPayload {
  @IsMongoId()
  groupId!: string;
}
