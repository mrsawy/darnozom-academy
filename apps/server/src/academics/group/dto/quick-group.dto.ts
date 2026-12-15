import { Transform } from 'class-transformer';
import { IsDateString, IsMongoId, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { GroupScheduleDto } from './group.dto';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class QuickGroupDto extends GroupScheduleDto {
  @Transform(trimmed)
  declare name: string;

  @IsOptional()
  @IsMongoId()
  programId?: string;

  @IsOptional()
  @IsMongoId()
  levelId?: string;

  @ValidateIf((dto: QuickGroupDto) => !dto.programId)
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  programName?: string;

  /** Optional: a course of the program and level to create (or reuse) before the group picks up its courses. */
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  courseName?: string;

  @ValidateIf((dto: QuickGroupDto) => !dto.levelId)
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  levelName?: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startDate!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  estimatedEndDate!: string;
}
