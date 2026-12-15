import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { OptionalNonNull } from '../../common/optional-non-null';

export class CreateTrainingCourseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsMongoId()
  programId!: string;

  @IsMongoId()
  levelId!: string;

  @IsOptional()
  @IsMongoId()
  subjectId?: string;

  /** Defaults to after the last course of the same program and level. */
  @IsOptional()
  @IsInt()
  @Min(1)
  order?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  suggestedSessions?: number;
}

export class UpdateTrainingCourseDto {
  @OptionalNonNull()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @OptionalNonNull()
  @IsMongoId()
  programId?: string;

  @OptionalNonNull()
  @IsMongoId()
  levelId?: string;

  /** null clears the subject */
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsMongoId()
  subjectId?: string | null;

  @OptionalNonNull()
  @IsInt()
  @Min(1)
  order?: number;

  /** null clears the suggestion */
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(500)
  suggestedSessions?: number | null;
}

export class UpdateTrainingCoursePayload {
  @IsMongoId()
  id!: string;

  @ValidateNested()
  @Type(() => UpdateTrainingCourseDto)
  data!: UpdateTrainingCourseDto;
}

export class FindTrainingCoursesPayload {
  @IsOptional()
  @IsMongoId()
  programId?: string;

  @IsOptional()
  @IsMongoId()
  levelId?: string;

  @IsOptional()
  @IsMongoId()
  subjectId?: string;
}

/** Sets the order of the courses of one program and level to the order given. */
export class ReorderTrainingCoursesPayload {
  @IsMongoId()
  programId!: string;

  @IsMongoId()
  levelId!: string;

  @IsArray()
  @ArrayMaxSize(200)
  @IsMongoId({ each: true })
  courseIds!: string[];
}
