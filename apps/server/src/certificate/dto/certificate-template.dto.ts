import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ArrayMaxSize, IsBoolean, IsArray } from 'class-validator';
import { CertificateBorderStyle, CertificateFont, CertificateOrientation, CertificateTemplateScope } from '@darnozom/shared-types';

export class CertificateFieldLayoutDto {
  @IsNumber()
  @Min(0)
  @Max(100)
  x!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  y!: number;

  @IsNumber()
  @Min(0.5)
  @Max(30)
  size!: number;

  @Matches(/^#[\da-f]{6}$/i)
  color!: string;

  @IsIn(['start', 'center', 'end'])
  align!: 'start' | 'center' | 'end';

  @IsOptional()
  @IsEnum(CertificateFont)
  font?: CertificateFont;

  @IsOptional()
  @IsBoolean()
  bold?: boolean;
}

export class CertificateTextLayoutDto extends CertificateFieldLayoutDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  text!: string;
}

export class CertificateBorderLayoutDto {
  @IsEnum(CertificateBorderStyle)
  style!: CertificateBorderStyle;

  @Matches(/^#[\da-f]{6}$/i)
  color!: string;

  @IsNumber()
  @Min(0.2)
  @Max(3)
  width!: number;

  @IsNumber()
  @Min(0)
  @Max(15)
  inset!: number;
}

export class CertificateSignatureLayoutDto {
  @IsString()
  @MaxLength(500)
  @Matches(/^(?!.*\.\.)[\w\-./]+$/, { message: 'fileKey must be a plain storage key' })
  fileKey!: string;

  @IsNumber()
  @Min(0)
  @Max(100)
  x!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  y!: number;

  @IsNumber()
  @Min(4)
  @Max(40)
  size!: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  caption?: string;

  @IsOptional()
  @Matches(/^#[\da-f]{6}$/i)
  captionColor?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.5)
  @Max(10)
  captionSize?: number;
}

export class CertificateQrLayoutDto {
  @IsNumber()
  @Min(0)
  @Max(100)
  x!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  y!: number;

  @IsNumber()
  @Min(4)
  @Max(40)
  size!: number;
}

export class CertificateTemplateLayoutDto {
  @IsObject()
  @ValidateNested()
  @Type(() => CertificateFieldLayoutDto)
  name!: CertificateFieldLayoutDto;

  @IsObject()
  @ValidateNested()
  @Type(() => CertificateFieldLayoutDto)
  date!: CertificateFieldLayoutDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CertificateFieldLayoutDto)
  serial?: CertificateFieldLayoutDto | null;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CertificateQrLayoutDto)
  qr?: CertificateQrLayoutDto | null;

  @IsOptional()
  @Matches(/^#[\da-f]{6}$/i)
  backgroundColor?: string | null;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CertificateBorderLayoutDto)
  border?: CertificateBorderLayoutDto | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => CertificateTextLayoutDto)
  texts?: CertificateTextLayoutDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => CertificateSignatureLayoutDto)
  signatures?: CertificateSignatureLayoutDto[];
}

/** Sets the template of a scope, replacing the current one. */
export class SetCertificateTemplatePayload {
  @IsEnum(CertificateTemplateScope)
  scope!: CertificateTemplateScope;

  /** Required for a program template; optional for a level template shared by programs. */
  @ValidateIf((o: SetCertificateTemplatePayload) => o.scope === CertificateTemplateScope.PROGRAM || o.programId != null)
  @IsMongoId()
  programId?: string;

  @ValidateIf((o: SetCertificateTemplatePayload) => o.scope === CertificateTemplateScope.LEVEL)
  @IsMongoId()
  levelId?: string;

  @ValidateIf((o: SetCertificateTemplatePayload) => o.scope === CertificateTemplateScope.GROUP)
  @IsMongoId()
  groupId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  /** Storage key of the uploaded background image; null or missing uses the built-in plain design. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Matches(/^(?!.*\.\.)[\w\-./]+$/, { message: 'fileKey must be a plain storage key' })
  fileKey?: string | null;

  @IsEnum(CertificateOrientation)
  orientation!: CertificateOrientation;

  @IsObject()
  @ValidateNested()
  @Type(() => CertificateTemplateLayoutDto)
  layout!: CertificateTemplateLayoutDto;
}

export class CertificateTemplateIdPayload {
  @IsMongoId()
  id!: string;
}

/** The template a group's certificates would use, to preview it. */
export class ResolveCertificateTemplatePayload {
  @IsMongoId()
  groupId!: string;
}
