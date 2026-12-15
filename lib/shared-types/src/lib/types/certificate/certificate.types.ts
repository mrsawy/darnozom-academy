export enum CertificateStatus {
  ELIGIBLE = 'ELIGIBLE',
  NAME_REVIEW = 'NAME_REVIEW',
  ISSUED = 'ISSUED',
}

export enum FinalResult {
  PASS = 'PASS',
  FAIL = 'FAIL',
}

export interface ICertificateRules {
  minAttendancePercent?: number; // 0-100
  minHomeworkAverage?: number; // 1-5
  requireExamPass?: boolean;
  requireFullyPaid?: boolean;
}

export interface ICertificateEligibility {
  attendancePercent: number;
  homeworkAverage: number;
  examPassed?: boolean;
  fullyPaid?: boolean;
  rulesSnapshot: ICertificateRules;
  isEligible: boolean;
  failedRules?: string[];
}

/** What a certificate certifies. The instructor chooses it when issuing. */
export enum CertificateType {
  /** Completing a whole program. One per student and program. */
  PROGRAM = 'PROGRAM',
  /** Completing a level of a program. One per student, program and level. */
  LEVEL = 'LEVEL',
  /** Completing a group's courses. One per student and group. */
  GROUP = 'GROUP',
}

/** Where a template applies. The most specific one wins: GROUP > LEVEL > PROGRAM > ORGANIZATION > SYSTEM. */
export enum CertificateTemplateScope {
  SYSTEM = 'SYSTEM',
  ORGANIZATION = 'ORGANIZATION',
  PROGRAM = 'PROGRAM',
  LEVEL = 'LEVEL',
  GROUP = 'GROUP',
}

export enum CertificateOrientation {
  LANDSCAPE = 'LANDSCAPE',
  PORTRAIT = 'PORTRAIT',
}

/** Where a value is drawn on the template: percentages of its width and height, so any template size works. */
export interface ICertificateFieldLayout {
  /** Horizontal anchor, 0-100 % of the width. */
  x: number;
  /** Vertical position of the text's middle, 0-100 % of the height. */
  y: number;
  /** Font size as a percentage of the template's height. */
  size: number;
  color: string;
  align: 'start' | 'center' | 'end';
}

export interface ICertificateTemplateLayout {
  name: ICertificateFieldLayout;
  date: ICertificateFieldLayout;
  serial?: ICertificateFieldLayout | null;
  /** The verification QR code: position of its centre and side as a percentage of the height. */
  qr?: { x: number; y: number; size: number } | null;
}

export interface ICertificateTemplate {
  _id: string;
  /** null for the system default. */
  organizationId: string | null;
  scope: CertificateTemplateScope;
  programId?: string | null;
  levelId?: string | null;
  groupId?: string | null;
  name: string;
  /** Storage key of the uploaded background image; null draws the built-in plain design. */
  fileKey: string | null;
  orientation: CertificateOrientation;
  layout: ICertificateTemplateLayout;
  createdAt?: string | Date;
}

/** Everything the client needs to draw and print an issued certificate. */
export interface ICertificatePrintData {
  certificate: ICertificate;
  template: ICertificateTemplate;
  /** Link to the template's background image; null for the built-in plain design. */
  templateFileUrl: string | null;
  programName: string;
  levelName: string;
  groupName: string;
  organizationName: string;
}

export interface AwardCertificateDto {
  groupId: string;
  studentId: string;
  type: CertificateType;
  /** Defaults to the student's account name. */
  nameAr?: string;
  nameEn?: string;
  /** Defaults to now. */
  issuedAt?: string;
}

export interface ICertificate {
  _id: string;
  organizationId: string;
  groupId: string;
  levelId: string;
  programId: string;
  type: CertificateType;
  templateId?: string | null;
  studentId: string;
  status: CertificateStatus;
  eligibility: ICertificateEligibility;
  nameAr: string;
  nameEn: string;
  nameConfirmedBy?: string;
  nameConfirmedAt?: string | Date;
  serial?: string;
  verificationToken?: string;
  issuedBy?: string;
  issuedAt?: string | Date;
  qrCodeDataUrl?: string;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export interface PublicCertificateVerification {
  studentNameAr: string;
  studentNameEn: string;
  courseName: string;
  levelName: string;
  organizationName: string;
  serial: string;
  issuedAt: string | Date;
}

export interface SetStudentFinalResultDto {
  finalResult: FinalResult;
}

export interface UpdateCertificateNameDto {
  nameAr: string;
  nameEn: string;
}

export interface GetCertificatesFilterDto {
  groupId?: string;
  type?: CertificateType;
  studentId?: string;
  status?: CertificateStatus;
}
