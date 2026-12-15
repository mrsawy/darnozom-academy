'use server';

import { createAuthorizedNatsRequest, createNatsRequest } from '@/lib/utils/createNatsRequest';
import type {
  AwardCertificateDto,
  CertificateOrientation,
  CertificateTemplateScope,
  ICertificatePrintData,
  ICertificateTemplate,
  ICertificateTemplateLayout,
  GetCertificatesFilterDto,
  ICertificate,
  PublicCertificateVerification,
  UpdateCertificateNameDto,
  FinalResult,
} from '@/lib/types/certificate/certificate';

export async function evaluateGroupCertificates(groupId: string) {
  return createAuthorizedNatsRequest<ICertificate[]>('certificates.evaluate', { id: groupId });
}

export async function getCertificates(filter: GetCertificatesFilterDto = {}) {
  return createAuthorizedNatsRequest<ICertificate[]>('certificates.list', filter);
}

export async function getCertificateById(id: string) {
  return createAuthorizedNatsRequest<ICertificate>('certificates.findOne', { id });
}

export async function updateCertificateName(id: string, data: UpdateCertificateNameDto) {
  return createAuthorizedNatsRequest<ICertificate>('certificates.updateName', {
    id,
    nameAr: data.nameAr,
    nameEn: data.nameEn,
  });
}

export async function confirmCertificateName(id: string) {
  return createAuthorizedNatsRequest<ICertificate>('certificates.confirmName', { id });
}

export async function issueCertificate(id: string) {
  return createAuthorizedNatsRequest<ICertificate>('certificates.issue', { id });
}

export async function verifyCertificatePublic(token: string) {
  return createNatsRequest<PublicCertificateVerification>('certificates.verifyPublic', { token });
}

export async function setStudentFinalResult(
  groupId: string,
  studentId: string,
  finalResult: FinalResult
) {
  return createAuthorizedNatsRequest('academics.groups.setFinalResult', {
    id: groupId,
    studentId,
    finalResult,
  });
}

export async function awardCertificate(data: AwardCertificateDto) {
  return createAuthorizedNatsRequest<ICertificate>('certificates.award', data);
}

export async function getCertificatePrintData(id: string) {
  return createAuthorizedNatsRequest<ICertificatePrintData>('certificates.print', { id });
}

export interface CertificateGroupSummary {
  issued: number;
  byType: Record<string, number>;
  studentsWithCertificate: number;
  activeStudents: number;
  certificates: {
    _id: string;
    studentId: string;
    type: string;
    serial?: string;
    issuedAt?: string;
  }[];
}

export async function getCertificateGroupSummary(groupId: string) {
  return createAuthorizedNatsRequest<CertificateGroupSummary>('certificates.groupSummary', {
    id: groupId,
  });
}

export async function getCertificateTemplates() {
  return createAuthorizedNatsRequest<ICertificateTemplate[]>('certificates.templates.list', {});
}

export interface SetCertificateTemplateInput {
  scope: CertificateTemplateScope;
  programId?: string;
  levelId?: string;
  groupId?: string;
  name: string;
  fileKey?: string | null;
  orientation: CertificateOrientation;
  layout: ICertificateTemplateLayout;
}

export async function setCertificateTemplate(data: SetCertificateTemplateInput) {
  return createAuthorizedNatsRequest<ICertificateTemplate>('certificates.templates.set', data);
}

export async function removeCertificateTemplate(id: string) {
  return createAuthorizedNatsRequest<unknown>('certificates.templates.remove', { id });
}
