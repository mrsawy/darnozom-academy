import {
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PageAssetKind } from '@darnozom/shared-types';

export class RequestPageAssetUploadUrlDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  fileName: string;

  @IsString()
  @MinLength(3)
  @MaxLength(120)
  mimeType: string;

  @IsNumber()
  @Min(1)
  sizeBytes: number;
}

export class RegisterPageAssetDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  fileName: string;

  @IsString()
  @MinLength(3)
  @MaxLength(120)
  mimeType: string;

  @IsNumber()
  @Min(1)
  sizeBytes: number;

  @IsString()
  @MinLength(3)
  s3Key: string;

  @IsOptional()
  @IsEnum(PageAssetKind)
  kind?: PageAssetKind;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
