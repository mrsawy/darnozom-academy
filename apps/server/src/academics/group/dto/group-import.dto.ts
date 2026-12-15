import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsInt,
  Max,
  Min,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
  IsEnum,
} from 'class-validator';
import { Country } from '@darnozom/shared-types';
import { GroupScheduleDto, ScheduleSlotDto } from './group.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const timestampOffset = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

class ImportSessionDto {
  @IsDateString({ strict: true })
  @Matches(timestampOffset)
  startsAt!: string;

  @IsDateString({ strict: true })
  @Matches(timestampOffset)
  endsAt!: string;
}

class ImportAccountDto {
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @Transform(trim)
  @IsOptional()
  @Matches(/^\+?\d{9,15}$/)
  phone?: string;
}

class ImportStudentDto extends ImportAccountDto {
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ImportAccountDto)
  father?: ImportAccountDto;
}

export class GroupImportEntryDto extends GroupScheduleDto {
  @IsOptional()
  declare schedule: ScheduleSlotDto[];

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startDate?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  estimatedEndDate?: string;

  @IsEnum(Country)
  country!: Country;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ImportAccountDto)
  instructor?: ImportAccountDto;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  programName!: string;

  /**
   * The group's courses by name, separated by "|". Missing courses are created in the program and level.
   * The group gets them in the courses' own order. Empty = every course of the program and level.
   */
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(1200)
  courseName?: string;

  /** Subject given to courses this import creates. */
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  subjectName?: string;

  /** Sessions for a group without dated sessions or a date range; defaults to the courses' suggested total. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  totalSessions?: number;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  levelName!: string;

  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ImportSessionDto)
  sessions!: ImportSessionDto[];

  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ImportStudentDto)
  students!: ImportStudentDto[];
}

export class GroupImportDto extends GroupImportEntryDto {
  @Equals(true)
  acknowledgeAccounts!: true;
}

export class GroupWorkbookImportDto {
  @Equals(true)
  acknowledgeAccounts!: true;

  @IsOptional()
  @IsBoolean()
  contentSent?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => GroupImportEntryDto)
  groups!: GroupImportEntryDto[];
}

export class QueueGroupWorkbookImportDto extends GroupWorkbookImportDto {
  @IsUUID('4')
  requestId!: string;
}

export class GroupWorkbookImportStatusDto {
  @IsUUID('4')
  requestId!: string;
}
