import { IsDateString, IsEnum, IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { CertificateStatus, CertificateType } from '@darnozom/shared-types';

export class EvaluateGroupCertificatesPayload {
  @IsMongoId()
  id!: string;
}

export class GetCertificatesPayload {
  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @IsOptional()
  @IsMongoId()
  studentId?: string;

  @IsOptional()
  @IsEnum(CertificateStatus)
  status?: CertificateStatus;

  @IsOptional()
  @IsEnum(CertificateType)
  type?: CertificateType;
}

/** The instructor gives a student a certificate of the chosen type. */
export class AwardCertificatePayload {
  @IsMongoId()
  groupId!: string;

  @IsMongoId()
  studentId!: string;

  @IsEnum(CertificateType)
  type!: CertificateType;

  /** Defaults to the student's account name. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nameAr?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nameEn?: string;

  /** Defaults to now. */
  @IsOptional()
  @IsDateString({ strict: true })
  issuedAt?: string;
}

export class CertificateIdPayload {
  @IsMongoId()
  id!: string;
}

export class UpdateCertificateNamePayload {
  @IsMongoId()
  id!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nameAr!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nameEn!: string;
}

export class VerifyCertificatePayload {
  @IsString()
  @IsNotEmpty()
  token!: string;
}
