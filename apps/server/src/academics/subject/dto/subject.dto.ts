import { Type } from 'class-transformer';
import { IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { OptionalNonNull } from '../../common/optional-non-null';

export class CreateSubjectDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class UpdateSubjectDto {
  @OptionalNonNull()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class UpdateSubjectPayload {
  @IsMongoId()
  id!: string;

  @ValidateNested()
  @Type(() => UpdateSubjectDto)
  data!: UpdateSubjectDto;
}
