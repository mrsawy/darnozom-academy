'use server';

import type { ICertificateRules } from '@darnozom/shared-types';
import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';
import type { CourseFormValues, ICourse, ILevel, ISubject } from '@/lib/types/academics/academics';

export async function getLevels() {
  return createAuthorizedNatsRequest<ILevel[]>('academics.levels.findAll', {});
}
export async function createLevel(data: {
  name: string;
  order?: number;
  ageRangeIds?: string[];
  certificateRules?: ICertificateRules;
}) {
  return createAuthorizedNatsRequest<ILevel>('academics.levels.create', data);
}
export async function updateLevel(
  id: string,
  data: {
    name?: string;
    order?: number;
    ageRangeIds?: string[];
    certificateRules?: ICertificateRules;
  }
) {
  return createAuthorizedNatsRequest<ILevel>('academics.levels.update', { id, data });
}
export async function deleteLevel(id: string) {
  return createAuthorizedNatsRequest<{ message: string }>('academics.levels.delete', { id });
}

export async function getSubjects() {
  return createAuthorizedNatsRequest<ISubject[]>('academics.subjects.findAll', {});
}
export async function createSubject(data: { name: string; description?: string }) {
  return createAuthorizedNatsRequest<ISubject>('academics.subjects.create', data);
}
export async function updateSubject(id: string, data: { name?: string; description?: string }) {
  return createAuthorizedNatsRequest<ISubject>('academics.subjects.update', { id, data });
}
export async function deleteSubject(id: string) {
  return createAuthorizedNatsRequest<{ message: string }>('academics.subjects.delete', { id });
}

export async function getCourses(
  filter: { programId?: string; levelId?: string; subjectId?: string } = {}
) {
  return createAuthorizedNatsRequest<ICourse[]>('academics.courses.findAll', filter);
}
export async function createCourse(data: CourseFormValues) {
  return createAuthorizedNatsRequest<ICourse>('academics.courses.create', data);
}
export async function updateCourse(
  id: string,
  data: Partial<Omit<CourseFormValues, 'subjectId' | 'suggestedSessions'>> & {
    subjectId?: string | null;
    suggestedSessions?: number | null;
  }
) {
  return createAuthorizedNatsRequest<ICourse>('academics.courses.update', { id, data });
}
export async function reorderCourses(programId: string, levelId: string, courseIds: string[]) {
  return createAuthorizedNatsRequest<ICourse[]>('academics.courses.reorder', {
    programId,
    levelId,
    courseIds,
  });
}
export async function deleteCourse(id: string) {
  return createAuthorizedNatsRequest<{ message: string }>('academics.courses.delete', { id });
}
