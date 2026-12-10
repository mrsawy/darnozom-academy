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
  IsNotEmpty,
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
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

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
  @IsInt()
  @Min(1)
  @Max(1000)
  minStudents!: number;

  @IsInt()
  @Min(1)
  @Max(1000)
  maxStudents!: number;

  @IsInt()
  @Min(1)
  @Max(500)
  totalSessions!: number;

  @IsOptional()
  @IsDateString()
  startDate?: string | null;

  @IsOptional()
  @IsDateString()
  estimatedEndDate?: string | null;
}

export class CreateGroupDto extends GroupDetailsDto {
  @IsOptional()
  @IsMongoId()
  levelId?: string;

  @IsOptional()
  @IsMongoId()
  cohortId?: string;
}

/** cohortId cannot change; required fields may be omitted but never nulled. */
export class UpdateGroupDto {
  @OptionalNonNull()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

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
  @Max(1000)
  minStudents?: number;

  @OptionalNonNull()
  @IsInt()
  @Min(1)
  @Max(1000)
  maxStudents?: number;

  @OptionalNonNull()
  @IsInt()
  @Min(1)
  @Max(500)
  totalSessions?: number;

  /** ISO date; null resets the group to the batch's start date. */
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
  coordinatorId?: string | null;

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
  levelId?: string;

  @IsOptional()
  @IsMongoId()
  cohortId?: string;

  @IsOptional()
  @IsEnum(GroupStatus)
  status?: GroupStatus;

  @IsOptional()
  @IsMongoId()
  teacherId?: string;

  @IsOptional()
  @IsMongoId()
  childId?: string;

  @IsOptional()
  @IsBoolean()
  atRisk?: boolean;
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

