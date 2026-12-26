'use server';

import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';
import type { GroupImportData } from '@/lib/utils/academics/group-import-file';
import { headers } from 'next/headers';
import type {
  GroupFormValues,
  GroupPlacement,
  GroupPageQuery,
  GroupQuery,
  IAttendanceMatrix,
  IGroup,
  IGroupDetail,
  IGroupPage,
  IGroupStudentOption,
  IStudentCandidate,
  ITeacherCandidate,
  QuickGroupValues,
} from '@/lib/types/academics/academics';
import type { WorkbookImportProgress } from '@darnozom/shared-types';

export async function getGroups(query: GroupQuery) {
  return createAuthorizedNatsRequest<IGroup[]>('academics.groups.findAll', query);
}
export async function getGroupsPage(query: GroupPageQuery) {
  return createAuthorizedNatsRequest<IGroupPage>('academics.groups.findPage', query);
}
export async function getGroupTeacherOptions() {
  return createAuthorizedNatsRequest<{ id: string; name: string }[]>(
    'academics.groups.filterTeachers',
    {}
  );
}
export async function searchGroupStudents(q: string) {
  return createAuthorizedNatsRequest<IGroupStudentOption[]>('academics.groups.searchStudents', {
    q,
  });
}
interface AcademicWorkbookResult {
  groupIds: string[];
  sessions: number;
  students: number;
  createdStudents: number;
  createdFathers: number;
  createdInstructors: number;
  updatedGroups: number;
}

export async function importAcademicWorkbook(data: {
  requestId: string;
  groups: GroupImportData[];
  acknowledgeAccounts: true;
  contentSent?: boolean;
}) {
  return createAuthorizedNatsRequest<{ requestId: string }>(
    'academics.groups.queueWorkbook',
    data,
    false,
    10_000
  );
}

export async function getAcademicWorkbookStatus(requestId: string) {
  return createAuthorizedNatsRequest<
    | { state: 'waiting' | 'active'; progress: WorkbookImportProgress }
    | { state: 'completed'; result: AcademicWorkbookResult; progress: WorkbookImportProgress }
    | { state: 'failed'; error: string; progress: WorkbookImportProgress }
  >('academics.groups.workbookStatus', { requestId }, false, 10_000);
}
export async function getGroup(id: string) {
  return createAuthorizedNatsRequest<IGroupDetail>('academics.groups.findOne', { id });
}
export async function createGroup(data: GroupFormValues & GroupPlacement) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.create', data);
}
export async function quickCreateGroup(data: QuickGroupValues) {
  const requestHeaders = await headers();
  // Prefer time zones supplied by the IP geolocation proxy. Local requests use the browser zone.
  const candidates = [
    requestHeaders.get('x-vercel-ip-timezone'),
    requestHeaders.get('cf-timezone'),
    data.timezone,
  ];
  const timezone =
    candidates.find((zone) => {
      if (!zone) return false;
      try {
        new Intl.DateTimeFormat('en', { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }) ?? 'UTC';
  return createAuthorizedNatsRequest<{ groupId: string }>('academics.groups.quickCreate', {
    ...data,
    timezone,
  });
}
export async function updateGroup(
  id: string,
  data: Partial<GroupFormValues> & {
    supervisorId?: string | null;
    programId?: string;
    levelId?: string;
  }
) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.update', { id, data });
}
export async function markGroupReady(id: string) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.markReady', { id });
}
export async function cancelGroup(id: string, reason: string) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.cancel', { id, reason });
}
export async function setContentSent(id: string, done: boolean) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.setContentSent', { id, done });
}
export async function getStudentCandidates(id: string, q: string) {
  return createAuthorizedNatsRequest<IStudentCandidate[]>('academics.groups.studentCandidates', {
    id,
    q,
  });
}
export async function addStudent(id: string, studentId: string) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.addStudent', { id, studentId });
}
export async function removeStudent(id: string, studentId: string) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.removeStudent', { id, studentId });
}
export async function setWhatsapp(id: string, studentId: string, whatsappAdded: boolean) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.setWhatsapp', {
    id,
    studentId,
    whatsappAdded,
  });
}
export async function assignTeacher(id: string, teacherId: string) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.assignTeacher', { id, teacherId });
}
export async function unassignTeacher(id: string) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.unassignTeacher', { id });
}
export async function getTeacherCandidates(id: string) {
  return createAuthorizedNatsRequest<ITeacherCandidate[]>('academics.groups.teacherCandidates', {
    id,
  });
}
export async function getGroupAttendanceMatrix(id: string) {
  return createAuthorizedNatsRequest<IAttendanceMatrix>('academics.groups.attendanceMatrix', {
    id,
  });
}

/** Replaces the group's curriculum (order and per-course session counts). Upcoming sessions follow. */
export async function setGroupCourses(
  id: string,
  courses: { courseId: string; sessionCount: number }[]
) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.setCourses', { id, courses });
}
/** Hand-edited plan of a group that has not started; an empty list goes back to the weekly schedule. */
export async function setGroupPlannedSessions(
  id: string,
  sessions: { date: string; startTime: string; durationMinutes: number; courseId?: string | null }[]
) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.setPlannedSessions', {
    id,
    sessions,
  });
}
/** Lays the courses over the group's open sessions again; `resetManual` also resets hand-picked ones. */
export async function redistributeGroupCourses(id: string, resetManual?: boolean) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.redistributeCourses', {
    id,
    resetManual,
  });
}
