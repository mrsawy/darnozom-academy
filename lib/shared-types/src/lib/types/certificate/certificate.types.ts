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

/** Fonts a template can use; the client maps each to a font stack. */
export enum CertificateFont {
  NASKH = 'NASKH',
  KUFI = 'KUFI',
  CALLIGRAPHY = 'CALLIGRAPHY',
  SANS = 'SANS',
  SERIF = 'SERIF',
  SCRIPT = 'SCRIPT',
}

export enum CertificateBorderStyle {
  NONE = 'NONE',
  SOLID = 'SOLID',
  DOUBLE = 'DOUBLE',
  DASHED = 'DASHED',
  DOTTED = 'DOTTED',
  ORNATE = 'ORNATE',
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
  font?: CertificateFont;
  bold?: boolean;
}

/**
 * A free place to write. `text` may hold {{name}}, {{date}}, {{program}}, {{level}}, {{group}}, {{organization}}
 * and {{serial}}, filled in when the certificate is drawn.
 */
export interface ICertificateTextLayout extends ICertificateFieldLayout {
  text: string;
}

export interface ICertificateBorderLayout {
  style: CertificateBorderStyle;
  color: string;
  /** Line thickness, as a percentage of the height (0.2-3). */
  width: number;
  /** Distance from the page edge, as a percentage of the height (0-15). */
  inset: number;
}

/** An uploaded signature (or stamp) image placed on the certificate, with an optional caption under it. */
export interface ICertificateSignatureLayout {
  /** Storage key of the uploaded image. */
  fileKey: string;
  x: number;
  y: number;
  /** Image height as a percentage of the template's height. */
  size: number;
  /** Written under the image, e.g. the signer's name and title. */
  caption?: string;
  captionColor?: string;
  captionSize?: number;
}

export interface ICertificateTemplateLayout {
  name: ICertificateFieldLayout;
  date: ICertificateFieldLayout;
  serial?: ICertificateFieldLayout | null;
  /** The verification QR code: position of its centre and side as a percentage of the height. */
  qr?: { x: number; y: number; size: number } | null;
  /** Page colour drawn behind everything when there is no background image. */
  backgroundColor?: string | null;
  border?: ICertificateBorderLayout | null;
  texts?: ICertificateTextLayout[];
  signatures?: ICertificateSignatureLayout[];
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
  /** Links to the layout's signature images, in the same order as `template.layout.signatures` (null when missing). */
  signatureFileUrls: (string | null)[];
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
