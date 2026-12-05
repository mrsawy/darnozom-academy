import {
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  CustomComponentFieldDef,
  CustomComponentRenderMode,
} from '@darnozom/shared-types';

export class CreateCustomComponentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  slug: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsEnum(CustomComponentRenderMode)
  renderMode?: CustomComponentRenderMode;

  @IsString()
  @MinLength(1)
  htmlTemplate: string;

  @IsOptional()
  @IsString()
  cssTemplate?: string;

  @IsOptional()
  @IsArray()
  fields?: CustomComponentFieldDef[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  linkedAssetIds?: string[];

  @IsOptional()
  @IsNumber()
  @Min(80)
  @Max(4000)
  iframeHeight?: number;
}

export class UpdateCustomComponentDto {
  @IsString()
  id: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsEnum(CustomComponentRenderMode)
  renderMode?: CustomComponentRenderMode;

  @IsOptional()
  @IsString()
  htmlTemplate?: string;

  @IsOptional()
  @IsString()
  cssTemplate?: string;

  @IsOptional()
  @IsArray()
  fields?: CustomComponentFieldDef[];

  @IsOptional()
  @IsNumber()
  @Min(80)
  @Max(4000)
  iframeHeight?: number;
}
