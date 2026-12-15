import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { OptionalNonNull } from '../../common/optional-non-null';

export class CertificateRulesDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  minAttendancePercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(5)
  minHomeworkAverage?: number;

  @IsOptional()
  @IsBoolean()
  requireExamPass?: boolean;

  @IsOptional()
  @IsBoolean()
  requireFullyPaid?: boolean;
}

export class CreateLevelDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  /** Defaults to after the organization's last level. */
  @IsOptional()
  @IsInt()
  @Min(1)
  order?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsMongoId({ each: true })
  ageRangeIds?: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => CertificateRulesDto)
  certificateRules?: CertificateRulesDto;
}

export class UpdateLevelDto {
  @OptionalNonNull()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @OptionalNonNull()
  @IsInt()
  @Min(1)
  order?: number;

  /** Replaces the level's age ranges; [] clears them. */
  @OptionalNonNull()
  @IsArray()
  @ArrayMaxSize(20)
  @IsMongoId({ each: true })
  ageRangeIds?: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => CertificateRulesDto)
  certificateRules?: CertificateRulesDto;
}

export class UpdateLevelPayload {
  @IsMongoId()
  id!: string;

  @ValidateNested()
  @Type(() => UpdateLevelDto)
  data!: UpdateLevelDto;
}
