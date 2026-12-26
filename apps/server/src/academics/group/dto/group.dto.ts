import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { FinalResult, GroupStatus, MeetingProvider } from '@darnozom/shared-types';
import { IsIanaTimeZone } from 'src/utils/validators/is-iana-timezone.validator';
import { OptionalNonNull } from '../../common/optional-non-null';

/** Links are rendered as hrefs: absolute http(s) only. */
const WEB_LINK = { protocols: ['http', 'https'], require_protocol: true };

export class ScheduleSlotDto {
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek!: number;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  startTime!: string;

  @IsInt()
  @Min(15)
  @Max(480)
  durationMinutes!: number;
}

export class GroupScheduleDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(14)
  @ValidateNested({ each: true })
  @Type(() => ScheduleSlotDto)
  schedule!: ScheduleSlotDto[];

  @IsIanaTimeZone()
  timezone!: string;

  /** AGORA runs the sessions inside the platform (no link needed); EXTERNAL_URL uses meetingLink. */
  @IsOptional()
  @IsEnum(MeetingProvider)
  meetingProvider?: MeetingProvider;

  /** null clears the link */
  @IsOptional()
  @IsUrl(WEB_LINK)
  meetingLink?: string | null;

  /** null clears the link */
  @IsOptional()
  @IsUrl(WEB_LINK)
  whatsappGroupLink?: string | null;
}

export class GroupDetailsDto extends GroupScheduleDto {
  /** Defaults to the sum of the courses' suggested sessions; split between them in proportion. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  totalSessions?: number;

  @IsOptional()
  @IsDateString()
  startDate?: string | null;

  @IsOptional()
  @IsDateString()
  estimatedEndDate?: string | null;
}

/** One course of a group's curriculum. Without a sessionCount, the group's total is split by suggested counts. */
export class GroupCourseInputDto {
  @IsMongoId()
  courseId!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  sessionCount?: number;
}

export class CreateGroupDto extends GroupDetailsDto {
  @IsMongoId()
  programId!: string;

  @IsMongoId()
  levelId!: string;

  /** The curriculum in order. Omitted = every course of the program and level, by their order. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => GroupCourseInputDto)
  courses?: GroupCourseInputDto[];
}

/** One course of a curriculum edit: the courses run in the order given. */
export class GroupCourseEditDto {
  @IsMongoId()
  courseId!: string;

  @IsInt()
  @Min(0)
  @Max(500)
  sessionCount!: number;
}

/** Replaces a group's curriculum. totalSessions becomes the sum of the session counts. */
export class SetGroupCoursesPayload {
  @IsMongoId()
  id!: string;

  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => GroupCourseEditDto)
  courses!: GroupCourseEditDto[];
}

/** One session of a hand-edited plan, in the group's own calendar and time zone. */
export class PlannedSessionEditDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  startTime!: string;

  @IsInt()
  @Min(15)
  @Max(480)
  durationMinutes!: number;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsMongoId()
  courseId?: string | null;
}

/** Replaces the plan of a group that has not started; an empty list goes back to the weekly schedule. */
export class SetPlannedSessionsPayload {
  @IsMongoId()
  id!: string;

  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => PlannedSessionEditDto)
  sessions!: PlannedSessionEditDto[];
}

export class RedistributeGroupCoursesPayload {
  @IsMongoId()
  id!: string;

  /** Also hand sessions whose course was set by hand back to the automatic blocks. */
  @IsOptional()
  @IsBoolean()
  resetManual?: boolean;
}

/** Required fields may be omitted but never nulled. Program and level can change; the courses are updated separately. */
export class UpdateGroupDto {
  @IsOptional()
  @IsMongoId()
  programId?: string;

  @IsOptional()
  @IsMongoId()
  levelId?: string;

  @OptionalNonNull()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(14)
  @ValidateNested({ each: true })
  @Type(() => ScheduleSlotDto)
  schedule?: ScheduleSlotDto[];

  @OptionalNonNull()
  @IsIanaTimeZone()
  timezone?: string;

  @OptionalNonNull()
  @IsInt()
  @Min(1)
  @Max(500)
  totalSessions?: number;

  /** ISO date; null clears it. */
  @IsOptional()
  @IsDateString()
  startDate?: string | null;

  @IsOptional()
  @IsDateString()
  estimatedEndDate?: string | null;

  /** AGORA runs the sessions inside the platform (no link needed); EXTERNAL_URL uses meetingLink. */
  @IsOptional()
  @IsEnum(MeetingProvider)
  meetingProvider?: MeetingProvider;

  /** null clears the link */
  @IsOptional()
  @IsUrl(WEB_LINK)
  meetingLink?: string | null;

  /** null clears the link */
  @IsOptional()
  @IsUrl(WEB_LINK)
  whatsappGroupLink?: string | null;

  /** null vacates the seat */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsMongoId()
  supervisorId?: string | null;
}

export class UpdateGroupPayload {
  @IsMongoId()
  id!: string;

  @ValidateNested()
  @Type(() => UpdateGroupDto)
  data!: UpdateGroupDto;
}

export class FindGroupsPayload {
  @IsOptional()
  @IsMongoId()
  programId?: string;

  @IsOptional()
  @IsMongoId()
  levelId?: string;

  @IsOptional()
  @IsMongoId()
  courseId?: string;

  @IsOptional()
  @IsEnum(GroupStatus)
  status?: GroupStatus;

  @IsOptional()
  @IsMongoId()
  teacherId?: string;

  @IsOptional()
  @IsMongoId()
  childId?: string;
}

/** One page of the admin groups table; every filter, including the text search, runs in the database. */
export class FindGroupsPagePayload extends FindGroupsPayload {
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek?: number;

  // Multi-value filters: a group matches when it satisfies ANY value of one filter, and ALL the filters set.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true })
  programIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true })
  levelIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true })
  courseIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsEnum(GroupStatus, { each: true })
  statuses?: GroupStatus[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true })
  teacherIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  dayOfWeeks?: number[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsMongoId({ each: true })
  studentIds?: string[];
}

export class SearchGroupStudentsPayload {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class CancelGroupPayload {
  @IsMongoId()
  id!: string;

  @IsString()
  @MaxLength(500)
  reason!: string;
}

export class ContentSentPayload {
  @IsMongoId()
  id!: string;

  @IsBoolean()
  done!: boolean;
}

export class StudentCandidatesPayload {
  @IsMongoId()
  id!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class GroupStudentPayload {
  @IsMongoId()
  id!: string;

  @IsMongoId()
  studentId!: string;
}

export class WhatsappPayload extends GroupStudentPayload {
  @IsBoolean()
  whatsappAdded!: boolean;
}

export class AssignTeacherPayload {
  @IsMongoId()
  id!: string;

  @IsMongoId()
  teacherId!: string;
}

export class SetFinalResultPayload extends GroupStudentPayload {
  @IsEnum(FinalResult)
  finalResult!: FinalResult;
}
