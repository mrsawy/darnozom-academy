import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsEnum, IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';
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

/**
 * Most task ids one hide or restore request may carry. Kept here, not in shared-types: a decorator argument is read when
 * the module loads, so a server running on an older shared-types build would get undefined and refuse every request.
 */
const MY_WORK_HIDE_MAX = 500;

export class MyWorkItemsPayload {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MY_WORK_HIDE_MAX)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  itemIds!: string[];
}
