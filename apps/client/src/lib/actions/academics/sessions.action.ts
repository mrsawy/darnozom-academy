'use server';

import type { AttendanceStatus } from '@darnozom/shared-types';
import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';
import type {
  AttendanceEntry,
  AttendanceReportQuery,
  IAttendanceReport,
  IGroup,
  ISession,
  ISessionDetail,
  ISupervisorVisit,
  JoinSessionResult,
  ReportValues,
  SessionQuery,
  SupervisorVisitQuery,
} from '@/lib/types/academics/academics';

export async function getSessions(query: SessionQuery) {
  return createAuthorizedNatsRequest<ISession[]>('academics.sessions.findAll', query);
}
export async function getSession(id: string) {
  return createAuthorizedNatsRequest<ISessionDetail>('academics.sessions.findOne', { id });
}
export async function startGroup(id: string) {
  return createAuthorizedNatsRequest<IGroup>('academics.groups.start', { id });
}
export async function cancelSession(id: string, reason: string) {
  return createAuthorizedNatsRequest<ISession>('academics.sessions.cancel', { id, reason });
}
export async function markAttendance(id: string, entries: AttendanceEntry[]) {
  return createAuthorizedNatsRequest<ISession>('academics.sessions.markAttendance', {
    id,
    entries,
  });
}
export async function markTeacherAttendance(id: string, status: AttendanceStatus) {
  return createAuthorizedNatsRequest<ISession>('academics.sessions.markTeacherAttendance', {
    id,
    status,
  });
}
export async function submitReport(id: string, data: ReportValues) {
  return createAuthorizedNatsRequest<ISession>('academics.sessions.submitReport', { id, data });
}
export async function editReport(id: string, data: ReportValues) {
  return createAuthorizedNatsRequest<ISession>('academics.sessions.editReport', { id, data });
}
export async function saveSupervisorReport(id: string, text: string) {
  return createAuthorizedNatsRequest<ISession>('academics.sessions.saveSupervisorReport', { id, text });
}
export async function createSession(data: {
  groupId: string;
  startsAt: string;
  endsAt: string;
  teacherId?: string;
}) {
  return createAuthorizedNatsRequest<ISession>('academics.sessions.create', data);
}
export async function rescheduleSession(data: { id: string; startsAt: string; endsAt: string }) {
  return createAuthorizedNatsRequest<ISession>('academics.sessions.reschedule', data);
}
export async function deleteSession(id: string) {
  return createAuthorizedNatsRequest<{ message: string }>('academics.sessions.delete', { id });
}

/** Records the caller joining the session (attendance is derived from it) and returns how to reach the meeting. */
export async function joinSession(id: string) {
  return createAuthorizedNatsRequest<JoinSessionResult>('academics.sessions.join', { id });
}
export async function heartbeatSession(id: string) {
  return createAuthorizedNatsRequest<void>('academics.sessions.heartbeat', { id });
}
export async function leaveSession(id: string) {
  return createAuthorizedNatsRequest<void>('academics.sessions.leave', { id });
}

/** Sets which of the group's courses a session teaches; `null` hands it back to the automatic layout. */
export async function setSessionCourse(id: string, courseId: string | null) {
  return createAuthorizedNatsRequest<ISession>('academics.sessions.setCourse', { id, courseId });
}

export async function getAttendanceReport(query: AttendanceReportQuery) {
  return createAuthorizedNatsRequest<IAttendanceReport>('academics.attendance.report', query);
}
export async function getSupervisorVisits(query: SupervisorVisitQuery) {
  return createAuthorizedNatsRequest<ISupervisorVisit[]>('academics.supervisorVisits.list', query);
}
export async function addSupervisorVisit(data: {
  sessionId: string;
  userId: string;
  joinedAt: string;
  leftAt: string;
  note?: string;
}) {
  return createAuthorizedNatsRequest<ISupervisorVisit>('academics.supervisorVisits.add', data);
}
export async function editSupervisorVisit(data: {
  id: string;
  joinedAt: string;
  leftAt: string;
  note?: string;
}) {
  return createAuthorizedNatsRequest<ISupervisorVisit>('academics.supervisorVisits.edit', data);
}
export async function removeSupervisorVisit(id: string) {
  return createAuthorizedNatsRequest<{ id: string }>('academics.supervisorVisits.remove', { id });
}
