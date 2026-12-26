'use client';

import { toast } from 'react-toastify';
import { useTranslations } from 'next-intl';
import {
  BillingSubscriptionStatus,
  GroupPaymentStatus,
  GroupStatus,
  GroupStudentStatus,
  SessionStatus,
  TaskStatus,
  type AttendanceStatus,
  type AvailabilitySlot,
  type FollowUpDecision,
  type ICertificateRules,
  type Roles,
} from '@darnozom/shared-types';
import { keepPreviousData } from '@tanstack/react-query';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@/lib/utils';
import {
  isArray,
  patchQueries,
  useOptimisticMutation,
  type OptimisticPatch,
} from '@/lib/utils/query/optimistic-mutation';
import { translateApiMessage } from '@/lib/utils/errors/translateApiMessage';
import { unwrap } from '@/lib/utils/academics/unwrap';
import * as programsApi from '@/lib/actions/academics/programs.action';
import * as structureApi from '@/lib/actions/academics/structure.action';
import * as groupsApi from '@/lib/actions/academics/groups.action';
import * as availabilityApi from '@/lib/actions/academics/teacher-availability.action';
import * as sessionsApi from '@/lib/actions/academics/sessions.action';
import * as followUpsApi from '@/lib/actions/academics/follow-ups.action';
import * as tasksApi from '@/lib/actions/academics/tasks.action';
import * as supervisionApi from '@/lib/actions/academics/supervision.action';
import * as teachersApi from '@/lib/actions/academics/teachers.action';
import { setAdditionalRoles } from '@/lib/actions/academics/additional-roles.action';
import * as billingApi from '@/lib/actions/billing/billing.action';
import type {
  CreateSubscriptionFormValues,
  IBillingSubscription,
} from '@/lib/types/billing/billing';
import type {
  AttendanceEntry,
  AttendanceReportQuery,
  CourseFormValues,
  IFollowUps,
  IGroupDetail,
  IGroupStudent,
  ISession,
  EvaluationQuery,
  GroupFormValues,
  GroupPageQuery,
  GroupQuery,
  ITask,
  ITasks,
  ReportValues,
  SessionQuery,
  SupervisionScores,
  SupervisorVisitQuery,
  TaskQuery,
  TeacherOverviewQuery,
} from '@/lib/types/academics/academics';

const ROOT = 'academics';

export interface CourseFilter {
  programId?: string;
  levelId?: string;
  subjectId?: string;
}

/**
 * Academics data is edited from several screens (a teacher's availability, a group's roster...), and the app-wide
 * default is `refetchOnMount: false`. Every query below therefore sets `refetchOnMount: true`, which still only
 * refetches when the cache is stale (e.g. right after a mutation invalidated it) so pages open with fresh data.
 */
export const academicsKeys = {
  programs: [ROOT, 'programs'] as const,
  program: (id: string) => [ROOT, 'program', id] as const,
  levels: [ROOT, 'levels'] as const,
  subjects: [ROOT, 'subjects'] as const,
  courses: (filter: CourseFilter) => [ROOT, 'courses', filter] as const,
  groups: (query: GroupQuery) => [ROOT, 'groups', query] as const,
  group: (id: string) => [ROOT, 'group', id] as const,
  attendanceMatrix: (id: string) => [ROOT, 'attendance-matrix', id] as const,
  teacherOverview: (query: TeacherOverviewQuery) => [ROOT, 'teacher-overview', query] as const,
  studentCandidates: (id: string, q: string) => [ROOT, 'student-candidates', id, q] as const,
  teacherCandidates: (id: string) => [ROOT, 'teacher-candidates', id] as const,
  myAvailability: [ROOT, 'my-availability'] as const,
  teacherAvailability: (teacherId: string) => [ROOT, 'teacher-availability', teacherId] as const,
  sessions: (query: SessionQuery) => [ROOT, 'sessions', query] as const,
  session: (id: string) => [ROOT, 'session', id] as const,
  attendanceReport: (query: AttendanceReportQuery) => [ROOT, 'attendance-report', query] as const,
  supervisorVisits: (query: SupervisorVisitQuery) => [ROOT, 'supervisor-visits', query] as const,
  followUps: (groupId: string) => [ROOT, 'follow-ups', groupId] as const,
  myTasks: (query: TaskQuery) => [ROOT, 'my-tasks', query] as const,
  groupTasks: (groupId: string) => [ROOT, 'group-tasks', groupId] as const,
  evaluations: (query: EvaluationQuery) => [ROOT, 'evaluations', query] as const,
  sessionEvaluations: (sessionId: string) => [ROOT, 'session-evaluations', sessionId] as const,
};

export const usePrograms = () =>
  useQuery({
    queryKey: academicsKeys.programs,
    refetchOnMount: true,
    queryFn: async () => unwrap(await programsApi.getPrograms()),
  });
export const useProgram = (id: string) =>
  useQuery({
    queryKey: academicsKeys.program(id),
    refetchOnMount: true,
    queryFn: async () => unwrap(await programsApi.getProgram(id)),
    enabled: !!id,
  });
export const useLevels = () =>
  useQuery({
    queryKey: academicsKeys.levels,
    refetchOnMount: true,
    queryFn: async () => unwrap(await structureApi.getLevels()),
  });
export const useSubjects = () =>
  useQuery({
    queryKey: academicsKeys.subjects,
    refetchOnMount: true,
    queryFn: async () => unwrap(await structureApi.getSubjects()),
  });
export const useCourses = (filter: CourseFilter = {}, enabled = true) =>
  useQuery({
    queryKey: academicsKeys.courses(filter),
    refetchOnMount: true,
    queryFn: async () => unwrap(await structureApi.getCourses(filter)),
    enabled,
  });
export const useGroups = (query: GroupQuery) =>
  useQuery({
    queryKey: academicsKeys.groups(query),
    refetchOnMount: true,
    queryFn: async () => unwrap(await groupsApi.getGroups(query)),
  });
/** One page of the admin groups table; the previous page stays on screen while the next one loads. */
export const useGroupsPage = (query: GroupPageQuery) =>
  useQuery({
    queryKey: [ROOT, 'groups', 'page', query] as const,
    refetchOnMount: true,
    placeholderData: keepPreviousData,
    queryFn: async () => unwrap(await groupsApi.getGroupsPage(query)),
  });
export const useGroupTeacherOptions = () =>
  useQuery({
    queryKey: [ROOT, 'groups', 'teacher-options'] as const,
    staleTime: 60_000,
    queryFn: async () => unwrap(await groupsApi.getGroupTeacherOptions()),
  });
export const useGroup = (id: string) =>
  useQuery({
    queryKey: academicsKeys.group(id),
    refetchOnMount: true,
    queryFn: async () => unwrap(await groupsApi.getGroup(id)),
    enabled: !!id,
  });
export const useGroupAttendanceMatrix = (id: string, enabled = true) =>
  useQuery({
    queryKey: academicsKeys.attendanceMatrix(id),
    refetchOnMount: true,
    queryFn: async () => unwrap(await groupsApi.getGroupAttendanceMatrix(id)),
    enabled: !!id && enabled,
  });
export const useTeacherOverview = (query: TeacherOverviewQuery) =>
  useQuery({
    queryKey: academicsKeys.teacherOverview(query),
    refetchOnMount: true,
    queryFn: async () => unwrap(await teachersApi.getTeacherOverview(query)),
    enabled: !!query.id,
  });
export const useStudentCandidates = (id: string, q: string) =>
  useQuery({
    queryKey: academicsKeys.studentCandidates(id, q),
    refetchOnMount: true,
    queryFn: async () => unwrap(await groupsApi.getStudentCandidates(id, q)),
    enabled: !!id,
  });
export const useTeacherCandidates = (id: string) =>
  useQuery({
    queryKey: academicsKeys.teacherCandidates(id),
    refetchOnMount: true,
    queryFn: async () => unwrap(await groupsApi.getTeacherCandidates(id)),
    enabled: !!id,
  });
export const useMyAvailability = () =>
  useQuery({
    queryKey: academicsKeys.myAvailability,
    refetchOnMount: true,
    queryFn: async () => unwrap(await availabilityApi.getMyAvailability()),
  });

export const useTeacherAvailability = (teacherId?: string) =>
  useQuery({
    queryKey: academicsKeys.teacherAvailability(teacherId ?? ''),
    refetchOnMount: true,
    queryFn: async () => unwrap(await availabilityApi.getTeacherAvailability(teacherId as string)),
    enabled: !!teacherId,
  });

export const useSaveTeacherAvailability = () =>
  useAcademicsMutation(
    async (v: { teacherId: string; timezone: string; slots: AvailabilitySlot[] }) =>
      unwrap(await availabilityApi.saveTeacherAvailability(v))
  );

/**
 * Shared mutation behaviour: success toast, refresh every academics query, translated error toast.
 * With `patch`, the change shows at once (see useOptimisticMutation) and rolls back on error.
 */
export function useAcademicsMutation<TVars, TResult>(
  fn: (vars: TVars) => Promise<TResult>,
  showSuccessToast = true,
  patch?: OptimisticPatch<TVars>,
  extraRoots: string[] = []
) {
  const t = useTranslations('Academics');
  const tErrors = useTranslations('errors');
  return useOptimisticMutation({
    mutationFn: fn,
    roots: [ROOT, ...extraRoots],
    patch,
    successMessage: showSuccessToast ? t('saved') : undefined,
    formatError: (error) => translateApiMessage(error.message, tErrors),
  });
}

/** Same key as billingKeys.groupSubscriptions (billing hooks import this file, not the reverse). */
const GROUP_SUBSCRIPTIONS_KEY = (groupId: string) => ['billing', 'group-subscriptions', groupId];

/* ---------- Cache patches: what the group page shows before the server answers ---------- */

export const patchGroupCache = (
  queryClient: QueryClient,
  groupId: string,
  update: (group: IGroupDetail) => IGroupDetail
) =>
  queryClient.setQueryData<IGroupDetail>(academicsKeys.group(groupId), (old) =>
    old ? update(old) : old
  );

export const patchGroupStudent = (
  queryClient: QueryClient,
  groupId: string,
  studentId: string,
  change: Partial<IGroupStudent>
) =>
  patchGroupCache(queryClient, groupId, (group) => ({
    ...group,
    students: group.students.map((s) => (s.studentId === studentId ? { ...s, ...change } : s)),
  }));

/** Mirrors the server: a running group keeps the student as withdrawn, otherwise they are dropped. */
export const dropGroupStudent = (queryClient: QueryClient, groupId: string, studentId: string) =>
  patchGroupCache(queryClient, groupId, (group) =>
    group.status === GroupStatus.RUNNING
      ? {
          ...group,
          students: group.students.map((s) =>
            s.studentId === studentId ? { ...s, status: GroupStudentStatus.WITHDRAWN } : s
          ),
        }
      : { ...group, students: group.students.filter((s) => s.studentId !== studentId) }
  );

const appendGroupStudent = (
  queryClient: QueryClient,
  groupId: string,
  studentId: string,
  name?: string
) =>
  patchGroupCache(queryClient, groupId, (group) =>
    group.students.some((s) => s.studentId === studentId)
      ? group
      : {
          ...group,
          people: name ? { ...group.people, [studentId]: name } : group.people,
          students: [
            ...group.students,
            {
              studentId,
              paymentStatus: GroupPaymentStatus.UNPAID,
              whatsappAdded: false,
              addedAt: new Date().toISOString(),
              status: GroupStudentStatus.ACTIVE,
            },
          ],
        }
  );

const patchSessions = (queryClient: QueryClient, update: (sessions: ISession[]) => ISession[]) =>
  patchQueries(
    queryClient,
    [ROOT, 'sessions'],
    (data): data is ISession[] => Array.isArray(data),
    update
  );

const patchSession = (queryClient: QueryClient, id: string, change: Partial<ISession>) => {
  patchSessions(queryClient, (sessions) =>
    sessions.map((s) => (s._id === id ? { ...s, ...change } : s))
  );
  queryClient.setQueryData<ISession>(academicsKeys.session(id), (old) =>
    old ? { ...old, ...change } : old
  );
};

export const useCreateProgram = () =>
  useAcademicsMutation(async (v: { name: string; description?: string }) =>
    unwrap(await programsApi.createProgram(v))
  );
export const useUpdateProgram = () =>
  useAcademicsMutation(async (v: { id: string; data: { name?: string; description?: string } }) =>
    unwrap(await programsApi.updateProgram(v.id, v.data))
  );
export const useDeleteProgram = () =>
  useAcademicsMutation(async (id: string) => unwrap(await programsApi.deleteProgram(id)));
export const useCreateLevel = () =>
  useAcademicsMutation(
    async (v: {
      name: string;
      order?: number;
      ageRangeIds?: string[];
      certificateRules?: ICertificateRules;
    }) => unwrap(await structureApi.createLevel(v))
  );
export const useUpdateLevel = () =>
  useAcademicsMutation(
    async (v: {
      id: string;
      data: {
        name?: string;
        order?: number;
        ageRangeIds?: string[];
        certificateRules?: ICertificateRules;
      };
    }) => unwrap(await structureApi.updateLevel(v.id, v.data))
  );
export const useDeleteLevel = () =>
  useAcademicsMutation(async (id: string) => unwrap(await structureApi.deleteLevel(id)));
export const useCreateSubject = () =>
  useAcademicsMutation(async (v: { name: string; description?: string }) =>
    unwrap(await structureApi.createSubject(v))
  );
export const useUpdateSubject = () =>
  useAcademicsMutation(async (v: { id: string; data: { name?: string; description?: string } }) =>
    unwrap(await structureApi.updateSubject(v.id, v.data))
  );
export const useDeleteSubject = () =>
  useAcademicsMutation(async (id: string) => unwrap(await structureApi.deleteSubject(id)));
export const useCreateCourse = () =>
  useAcademicsMutation(async (v: CourseFormValues) => unwrap(await structureApi.createCourse(v)));
export const useUpdateCourse = () =>
  useAcademicsMutation(
    async (v: { id: string; data: Parameters<typeof structureApi.updateCourse>[1] }) =>
      unwrap(await structureApi.updateCourse(v.id, v.data))
  );
export const useReorderCourses = () => {
  const queryClient = useQueryClient();
  const t = useTranslations('Academics');
  const tErrors = useTranslations('errors');
  return useMutation({
    mutationFn: async (v: { programId: string; levelId: string; courseIds: string[] }) =>
      unwrap(await structureApi.reorderCourses(v.programId, v.levelId, v.courseIds)),
    // Show the new order immediately instead of waiting for the refetch.
    onMutate: async (v) => {
      await queryClient.cancelQueries({ queryKey: [ROOT, 'courses'] });
      const previous = queryClient.getQueriesData<{ _id: string }[]>({
        queryKey: [ROOT, 'courses'],
      });
      const position = new Map(v.courseIds.map((id, index) => [id, index]));
      queryClient.setQueriesData<{ _id: string }[]>({ queryKey: [ROOT, 'courses'] }, (old) => {
        if (!Array.isArray(old) || !old.every((c) => position.has(c._id))) return old;
        return old.toSorted((a, b) => position.get(a._id)! - position.get(b._id)!);
      });
      return { previous };
    },
    onSuccess: () => {
      toast.success(t('saved'));
    },
    onError: (error: Error, _v, context) => {
      context?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
      toast.error(translateApiMessage(error.message, tErrors));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [ROOT] });
    },
  });
};
export const useDeleteCourse = () =>
  useAcademicsMutation(async (id: string) => unwrap(await structureApi.deleteCourse(id)));
export const useSetGroupCourses = () =>
  useAcademicsMutation(
    async (v: { id: string; courses: { courseId: string; sessionCount: number }[] }) =>
      unwrap(await groupsApi.setGroupCourses(v.id, v.courses))
  );
export const useSetGroupPlannedSessions = () =>
  useAcademicsMutation(
    async (v: {
      id: string;
      sessions: {
        date: string;
        startTime: string;
        durationMinutes: number;
        courseId?: string | null;
      }[];
    }) => unwrap(await groupsApi.setGroupPlannedSessions(v.id, v.sessions))
  );
export const useRedistributeGroupCourses = () =>
  useAcademicsMutation(async (v: { id: string; resetManual?: boolean }) =>
    unwrap(await groupsApi.redistributeGroupCourses(v.id, v.resetManual))
  );
export const useSetSessionCourse = () =>
  useAcademicsMutation(
    async (v: { id: string; courseId: string | null }) =>
      unwrap(await sessionsApi.setSessionCourse(v.id, v.courseId)),
    true,
    (qc, v) => patchSession(qc, v.id, { courseId: v.courseId, courseManuallySet: true })
  );
export const useCreateGroup = () =>
  useAcademicsMutation(async (v: Parameters<typeof groupsApi.createGroup>[0]) =>
    unwrap(await groupsApi.createGroup(v))
  );
export const useQuickCreateGroup = () =>
  useAcademicsMutation(async (values: Parameters<typeof groupsApi.quickCreateGroup>[0]) =>
    unwrap(await groupsApi.quickCreateGroup(values))
  );
export const useImportAcademicWorkbook = (
  onProgress?: (progress: import('@darnozom/shared-types').WorkbookImportProgress) => void
) =>
  useAcademicsMutation(
    async ({
      resume,
      ...values
    }: Parameters<typeof groupsApi.importAcademicWorkbook>[0] & { resume?: boolean }) => {
      const requestId = resume
        ? values.requestId
        : unwrap(await groupsApi.importAcademicWorkbook(values)).requestId;
      let failedChecks = 0;
      for (;;) {
        await new Promise<void>((resolve) => setTimeout(resolve, 2000));
        let status;
        try {
          status = unwrap(await groupsApi.getAcademicWorkbookStatus(requestId));
        } catch (error) {
          if (++failedChecks >= 3) throw error;
          continue;
        }
        failedChecks = 0;
        if (status.state === 'failed') {
          const error = status.error || 'groupImportJobFailed';
          onProgress?.({
            ...status.progress,
            phase: 'failed',
            error,
            outcomes: status.progress?.outcomes ?? [],
          });
          throw new Error(error);
        }
        if (status.progress) onProgress?.(status.progress);
        if (status.state === 'completed') return status.result;
      }
    },
    false
  );
export const useUpdateGroup = () => {
  const queryClient = useQueryClient();
  const t = useTranslations('Academics');
  const tErrors = useTranslations('errors');
  return useMutation({
    mutationFn: async (v: {
      id: string;
      data: Partial<GroupFormValues> & {
        supervisorId?: string | null;
        programId?: string;
        levelId?: string;
      };
    }) => unwrap(await groupsApi.updateGroup(v.id, v.data)),
    // Show the edit at once; put the old group back if the server refuses it.
    onMutate: async (v) => {
      await queryClient.cancelQueries({ queryKey: academicsKeys.group(v.id) });
      const previous = queryClient.getQueryData(academicsKeys.group(v.id));
      patchGroupCache(queryClient, v.id, (group) => ({ ...group, ...v.data }) as IGroupDetail);
      toast.success(t('saved'));
      return { previous };
    },
    onSuccess: (updated, v) => {
      // The server's version carries derived fields (readiness, sessions) the edit could not guess.
      queryClient.setQueryData(academicsKeys.group(v.id), (old: object | undefined) =>
        old && updated ? { ...old, ...updated } : old
      );
    },
    onError: (error: Error, v, context) => {
      if (context) queryClient.setQueryData(academicsKeys.group(v.id), context.previous);
      toast.error(translateApiMessage(error.message, tErrors));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [ROOT] });
    },
  });
};
export const useMarkGroupReady = () =>
  useAcademicsMutation(async (id: string) => unwrap(await groupsApi.markGroupReady(id)));
export const useCancelGroup = () =>
  useAcademicsMutation(async (v: { id: string; reason: string }) =>
    unwrap(await groupsApi.cancelGroup(v.id, v.reason))
  );
export const useSetContentSent = () =>
  useAcademicsMutation(
    async (v: { id: string; done: boolean }) =>
      unwrap(await groupsApi.setContentSent(v.id, v.done)),
    true,
    (qc, v) => patchGroupCache(qc, v.id, (g) => ({ ...g, contentSent: { done: v.done } }))
  );
export const useAddStudent = () =>
  useAcademicsMutation(
    async (v: { id: string; studentId: string; name?: string }) =>
      unwrap(await groupsApi.addStudent(v.id, v.studentId)),
    true,
    (qc, v) => appendGroupStudent(qc, v.id, v.studentId, v.name)
  );
/**
 * Adds a student to a group together with their subscription. The row appears at once; the
 * subscription is created only after the student joined, and a failure rolls both back.
 */
export const useAddStudentWithSubscription = () =>
  useAcademicsMutation(
    async (v: {
      groupId: string;
      studentId: string;
      name: string;
      subscription: CreateSubscriptionFormValues;
    }) => {
      unwrap(await groupsApi.addStudent(v.groupId, v.studentId));
      return unwrap(await billingApi.createSubscription(v.subscription));
    },
    true,
    (qc, v) => {
      appendGroupStudent(qc, v.groupId, v.studentId, v.name);
      const now = new Date().toISOString();
      qc.setQueryData<IBillingSubscription[]>(GROUP_SUBSCRIPTIONS_KEY(v.groupId), (old) =>
        old
          ? [
              ...old,
              {
                _id: `optimistic-${v.studentId}`,
                organizationId: '',
                familyId: '',
                createdBy: '',
                status: BillingSubscriptionStatus.ACTIVE,
                createdAt: now,
                updatedAt: now,
                ...v.subscription,
              },
            ]
          : old
      );
    },
    ['billing']
  );
export const useRemoveStudent = () =>
  useAcademicsMutation(
    async (v: { id: string; studentId: string }) =>
      unwrap(await groupsApi.removeStudent(v.id, v.studentId)),
    true,
    (qc, v) => {
      dropGroupStudent(qc, v.id, v.studentId);
      // The server removes the student's subscription with them.
      qc.setQueryData<IBillingSubscription[]>(GROUP_SUBSCRIPTIONS_KEY(v.id), (old) =>
        old?.filter((sub) => !sub.items.some((item) => item.studentId === v.studentId))
      );
    },
    ['billing']
  );
export const useSetWhatsapp = () =>
  useAcademicsMutation(
    async (v: { id: string; studentId: string; whatsappAdded: boolean }) =>
      unwrap(await groupsApi.setWhatsapp(v.id, v.studentId, v.whatsappAdded)),
    true,
    (qc, v) => patchGroupStudent(qc, v.id, v.studentId, { whatsappAdded: v.whatsappAdded })
  );
export const useAssignTeacher = () =>
  useAcademicsMutation(
    async (v: { id: string; teacherId: string; teacherName?: string }) =>
      unwrap(await groupsApi.assignTeacher(v.id, v.teacherId)),
    true,
    (qc, v) =>
      patchGroupCache(qc, v.id, (g) => ({
        ...g,
        teacherId: v.teacherId,
        teacherName: v.teacherName ?? g.teacherName,
      }))
  );
export const useUnassignTeacher = () =>
  useAcademicsMutation(
    async (id: string) => unwrap(await groupsApi.unassignTeacher(id)),
    true,
    (qc, id) => patchGroupCache(qc, id, (g) => ({ ...g, teacherId: null, teacherName: null }))
  );
export const useSaveMyAvailability = () =>
  useAcademicsMutation(async (v: { timezone: string; slots: AvailabilitySlot[] }) =>
    unwrap(await availabilityApi.saveMyAvailability(v))
  );
export const useSetAdditionalRoles = () =>
  useAcademicsMutation(async (v: { userId: string; additionalRoles: Roles[] }) =>
    unwrap(await setAdditionalRoles(v.userId, v.additionalRoles))
  );

export const useSessions = (query: SessionQuery, enabled = true) =>
  useQuery({
    queryKey: academicsKeys.sessions(query),
    refetchOnMount: true,
    queryFn: async () => unwrap(await sessionsApi.getSessions(query)),
    enabled,
  });
export const useSession = (id: string) =>
  useQuery({
    queryKey: academicsKeys.session(id),
    refetchOnMount: true,
    queryFn: async () => unwrap(await sessionsApi.getSession(id)),
    enabled: !!id,
  });
/** Attendance per student or per instructor; refetches after any attendance edit (they share the academics root). */
export const useAttendanceReport = (query: AttendanceReportQuery, enabled = true) =>
  useQuery({
    queryKey: academicsKeys.attendanceReport(query),
    refetchOnMount: true,
    queryFn: async () => unwrap(await sessionsApi.getAttendanceReport(query)),
    enabled,
    placeholderData: keepPreviousData,
  });
/** Admin only: the supervisor visit log. */
export const useSupervisorVisits = (query: SupervisorVisitQuery, enabled = true) =>
  useQuery({
    queryKey: academicsKeys.supervisorVisits(query),
    refetchOnMount: true,
    queryFn: async () => unwrap(await sessionsApi.getSupervisorVisits(query)),
    enabled,
    placeholderData: keepPreviousData,
  });
export const useFollowUps = (groupId: string, enabled = true) =>
  useQuery({
    queryKey: academicsKeys.followUps(groupId),
    refetchOnMount: true,
    queryFn: async () => unwrap(await followUpsApi.getFollowUps(groupId)),
    enabled: enabled && !!groupId,
  });
export const useStartGroup = () =>
  useAcademicsMutation(async (id: string) => unwrap(await sessionsApi.startGroup(id)));
export const useCreateSession = () =>
  useAcademicsMutation(
    async (v: { groupId: string; startsAt: string; endsAt: string; teacherId?: string }) =>
      unwrap(await sessionsApi.createSession(v))
  );
export const useRescheduleSession = () =>
  useAcademicsMutation(
    async (v: { id: string; startsAt: string; endsAt: string }) =>
      unwrap(await sessionsApi.rescheduleSession(v)),
    true,
    (qc, v) => patchSession(qc, v.id, { startsAt: v.startsAt, endsAt: v.endsAt })
  );
export const useDeleteSession = () =>
  useAcademicsMutation(
    async (id: string) => unwrap(await sessionsApi.deleteSession(id)),
    true,
    (qc, id) => patchSessions(qc, (sessions) => sessions.filter((s) => s._id !== id))
  );
export const useCancelSession = () =>
  useAcademicsMutation(
    async (v: { id: string; reason: string }) =>
      unwrap(await sessionsApi.cancelSession(v.id, v.reason)),
    true,
    (qc, v) => patchSession(qc, v.id, { status: SessionStatus.CANCELLED, cancelReason: v.reason })
  );
export const useMarkAttendance = () =>
  useAcademicsMutation(async (v: { id: string; entries: AttendanceEntry[] }) =>
    unwrap(await sessionsApi.markAttendance(v.id, v.entries))
  );
export const useMarkTeacherAttendance = () =>
  useAcademicsMutation(async (v: { id: string; status: AttendanceStatus }) =>
    unwrap(await sessionsApi.markTeacherAttendance(v.id, v.status))
  );
export const useAddSupervisorVisit = () =>
  useAcademicsMutation(
    async (v: { sessionId: string; userId: string; joinedAt: string; leftAt: string; note?: string }) =>
      unwrap(await sessionsApi.addSupervisorVisit(v))
  );
export const useEditSupervisorVisit = () =>
  useAcademicsMutation(
    async (v: { id: string; joinedAt: string; leftAt: string; note?: string }) =>
      unwrap(await sessionsApi.editSupervisorVisit(v))
  );
export const useRemoveSupervisorVisit = () =>
  useAcademicsMutation(async (id: string) => unwrap(await sessionsApi.removeSupervisorVisit(id)));
export const useSubmitReport = () =>
  useAcademicsMutation(async (v: { id: string; data: ReportValues }) =>
    unwrap(await sessionsApi.submitReport(v.id, v.data))
  );
export const useEditReport = () =>
  useAcademicsMutation(async (v: { id: string; data: ReportValues }) =>
    unwrap(await sessionsApi.editReport(v.id, v.data))
  );
export const useSaveSupervisorReport = () =>
  useAcademicsMutation(async (v: { id: string; text: string }) =>
    unwrap(await sessionsApi.saveSupervisorReport(v.id, v.text))
  );
export const useUpdateFollowUp = () =>
  useAcademicsMutation(
    async (v: { id: string; data: { parentFeedback?: string; decision?: FollowUpDecision } }) =>
      unwrap(await followUpsApi.updateFollowUp(v.id, v.data)),
    true,
    (qc, v) =>
      patchQueries(
        qc,
        [ROOT, 'follow-ups'],
        (data): data is IFollowUps => !!data && Array.isArray((data as IFollowUps).rows),
        (data) => ({
          ...data,
          rows: data.rows.map((row) => (row._id === v.id ? { ...row, ...v.data } : row)),
        })
      )
  );
export const useMyTasks = (query: TaskQuery, enabled = true) =>
  useQuery({
    queryKey: academicsKeys.myTasks(query),
    refetchOnMount: true,
    queryFn: async (): Promise<ITasks> => unwrap(await tasksApi.getMyTasks(query)),
    enabled,
  });
export const useGroupTasks = (groupId: string, enabled = true) =>
  useQuery({
    queryKey: academicsKeys.groupTasks(groupId),
    refetchOnMount: true,
    queryFn: async (): Promise<ITasks> => unwrap(await tasksApi.getGroupTasks(groupId)),
    enabled: enabled && Boolean(groupId),
  });
export const useMarkTaskDone = () =>
  useAcademicsMutation(
    async (id: string): Promise<ITask> => unwrap(await tasksApi.markTaskDone(id)),
    true,
    (qc, id) => {
      for (const key of [
        [ROOT, 'group-tasks'],
        [ROOT, 'my-tasks'],
      ]) {
        patchQueries(qc, key, isArray, (tasks) =>
          tasks.map((task) => (task._id === id ? { ...task, status: TaskStatus.DONE } : task))
        );
      }
    }
  );

export const useEvaluations = (query: EvaluationQuery, enabled = true) =>
  useQuery({
    queryKey: academicsKeys.evaluations(query),
    refetchOnMount: true,
    queryFn: async () => unwrap(await supervisionApi.getEvaluations(query)),
    enabled,
  });

export const useSessionEvaluations = (sessionId: string, enabled = true) =>
  useQuery({
    queryKey: academicsKeys.sessionEvaluations(sessionId),
    refetchOnMount: true,
    queryFn: async () => unwrap(await supervisionApi.getSessionEvaluations(sessionId)),
    enabled: enabled && Boolean(sessionId),
  });

export const useCreateEvaluation = () =>
  useAcademicsMutation(async (vars: { sessionId: string; data: SupervisionScores }) =>
    unwrap(await supervisionApi.createEvaluation(vars.sessionId, vars.data))
  );

export const useUpdateEvaluation = () =>
  useAcademicsMutation(async (vars: { id: string; data: SupervisionScores }) =>
    unwrap(await supervisionApi.updateEvaluation(vars.id, vars.data))
  );
