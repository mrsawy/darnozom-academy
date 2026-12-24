# Group Session Attendance Review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, one task at a time). Steps use checkbox syntax.

**Goal:** One shared "who can edit what" rule for session attendance, supervisor-scoped sessions, an admin-only supervisor visit log, attendance reports and a calendar that shows attendance.

**Architecture:** Attendance stays embedded in `Session`. A pure function `attendanceRights` decides every edit; services enforce it and the API returns it as `rights` so the client only renders. Supervisor visits reuse `SessionPresence` (role `SUPERVISOR`) with an override and soft-remove. Every attendance write appends to `Session.attendanceLog`.

**Tech Stack:** NestJS microservice (NATS message patterns), Mongoose, Jest (server, `ts-jest`); Next.js 16 + React Query + next-intl (client), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-group-session-attendance-review-design.md` (read §16 for the builder calls).

## Global Constraints

- Join window: 60 min before `startsAt` to 60 min after `endsAt`; `AUTO_LATE_AFTER_MINUTES = 10` unchanged.
- Admins = `SUPER_ADMIN`, `ADMIN`, `PLATFORM_ADMIN` (`ATTENDANCE_ADMIN_ROLES`). `MANAGER` is **not** an admin here; add no new `MANAGER` reference.
- Nobody edits their own instructor attendance, admins included. No end limit for attendance edits; cancelled sessions never editable.
- Supervisor visits visible to admins only. Report 24 h window untouched.
- Every user-facing string in both `apps/client/messages/en.json` and `ar.json`. URL literals go in `routes.constants.ts`. Table rows use `rowActionProps` (row click → view page, else edit page).
- One node job at a time (`--maxWorkers=2`), targeted test files only.

## Review Focus

- Instructor joins after the end-of-session sweep → still gets PRESENT/LATE, `AUTO` `ABSENT` replaced, `MANUAL` never replaced.
- Instructor with `teacherAttendance: null` or `ABSENT`/`EXCUSED` tries to mark students → rejected with `INSTRUCTOR_NOT_ATTENDED`.
- Supervisor with no groups sees an empty list (not the whole org).
- Supervisor requests another supervisor's group matrix or session by id → not found.
- Report endpoint called by manager/accountant/student → forbidden; a 500+ session range still aggregates correctly (not capped at 500).

## Task 1: Shared constants, roles, errors

**Files:** modify `lib/shared-types/src/lib/types/academics/academics.types.ts`, `lib/shared-types/src/lib/types/role/role/role-helpers.ts`, `lib/shared-types/src/lib/messages/academics-errors.enum.ts`; test `role-helpers.spec.ts`.

**Produces:** `ATTENDANCE_OPEN_MINUTES_BEFORE = 60`, `PRESENCE_GRACE_MINUTES = 60`; `ATTENDANCE_ADMIN_ROLES: readonly Roles[]`; `AttendanceLogTarget` enum (`STUDENT`, `INSTRUCTOR`); errors `INSTRUCTOR_NOT_ATTENDED`, `ATTENDANCE_NOT_ALLOWED`, `ATTENDANCE_SELF_EDIT`, `PRESENCE_NOT_FOUND`, `PRESENCE_INVALID`.

- [ ] Test: `ATTENDANCE_ADMIN_ROLES` equals SUPER_ADMIN, ADMIN, PLATFORM_ADMIN and excludes MANAGER; implement; run the shared-types spec.
- [ ] Update existing specs that hard-code 15 (`presence.spec.ts`, `session-rules.spec.ts`, `attendance-matrix.spec.ts`, client `join-window` test) to 60.

## Task 2: `attendanceRights` domain function

**Files:** create `apps/server/src/academics/domain/attendance-rights.ts` + `.spec.ts`.

**Produces:** `attendanceRights(input: { actor: {_id; roleName; additionalRoles?}; session: {teacherId; status; startsAt; teacherAttendance?}; group: {supervisorId?}; now: Date }): AttendanceRights` where `AttendanceRights = { canEditStudents; canEditInstructor; canSeeSupervisorVisits; canEditSupervisorVisits; studentsBlockedReason?: 'CANCELLED'|'NOT_OPEN_YET'|'INSTRUCTOR_NOT_ATTENDED'|'NOT_ALLOWED' }`.

- [ ] Table-driven spec: each role (admin, group supervisor, other supervisor, session instructor attended / not attended / absent, instructor on another session, manager, accountant, student) × status (SCHEDULED open, before window, REPORT_PENDING, COMPLETED, CANCELLED) × target. Assert: instructor never `canEditInstructor`; admin who is the session teacher also false; COMPLETED editable for admin/supervisor/attended instructor; supervisor visits only for admins.
- [ ] Implement with `isAttended = PRESENT|LATE`; open from `startsAt - ATTENDANCE_OPEN_MINUTES_BEFORE`.

## Task 3: Entities

**Files:** modify `session/entities/session.entity.ts` (add `attendanceLog` sub-schema `{at, by, target, userId, from, to, source, note?}`), `session/entities/session-presence.entity.ts` (add `source`, `override`, `removedAt`, `removedBy`), `session/session.types.ts` (types + `rights` on `SessionDetailView`, `attendanceLog`, `people` for log).

- [ ] No separate test; covered by Tasks 4–7. Add `appendLog` helper in `domain/attendance-log.ts` (`buildLogEntry(...)`) with a small spec.

## Task 4: Attendance writes

**Files:** modify `session/session-attendance.service.ts` + spec.

**Produces:** `markStudents(actor, id, entries, now)` and `markTeacher(actor, id, status, now)` that load the group's `supervisorId`, call `attendanceRights`, throw `ForbiddenException(ATTENDANCE_NOT_ALLOWED | ATTENDANCE_SELF_EDIT)` / `ConflictException(INSTRUCTOR_NOT_ATTENDED | ATTENDANCE_CLOSED)`, no A1 default, accept `COMPLETED`, and push one `attendanceLog` entry per changed row.

- [ ] Specs: instructor not attended rejected; instructor editing own rejected; supervisor of the group allowed on COMPLETED; other supervisor rejected; admin allowed; log entries written with `from` and `to`; A1 removed (no `teacherAttendance` write on student marks).

## Task 5: Presence service

**Files:** modify `session/session-presence.service.ts`, `session/session-status.processor.ts` if it triggers the sweep + specs.

- [ ] `markNoShows` only for sessions with `endsAt + PRESENCE_GRACE_MINUTES <= now`.
- [ ] `applyAutoAttendance` also replaces an existing `AUTO` `ABSENT` row, never `MANUAL`; both paths append a log entry (`source: AUTO`).
- [ ] Observers (supervisor/admin/manager) keep `PresenceRole.SUPERVISOR` rows; `source: AUTO`.

## Task 6: Supervisor scope and rights in views

**Files:** modify `domain/session-scope.ts`, `session/session-query.service.ts`, `group/group-attendance.service.ts` + specs.

- [ ] `resolveSessionScope` returns `{kind:'SUPERVISOR', supervisorId}` when the actor's only org-wide reader role is `SUPERVISOR`; `resolveScope` turns it into `groupId: {$in: <groups where supervisorId = actor, not deleted>}` (plus own taught sessions if also INSTRUCTOR). Empty group list → empty result, never org-wide.
- [ ] `findOne` adds `rights` (via `attendanceRights`), `attendanceLog` (admins, group supervisor, session teacher only) and drops `SUPERVISOR` presence rows unless `canSeeSupervisorVisits`. `findAll` rows get `rights` too (cheap pure call; fetch the groups' supervisorIds in the existing group query).
- [ ] `GroupAttendanceService.matrix`: supervisor-only actors restricted to groups they supervise.

## Task 7: Supervisor visit log (admin only)

**Files:** create `session/supervisor-visits.service.ts` + spec, DTOs in `session/dto/supervisor-visit.dto.ts`; modify `session.controller.message.ts`, `academics.module.ts`.

**Produces:** patterns `academics.supervisorVisits.list` (filters supervisorId, groupId, from, to), `.add` (`{sessionId, userId, joinedAt, leftAt, note?}`), `.edit` (`{id, joinedAt, leftAt, note?}` → writes `override`), `.remove` (`{id}` → `removedAt/removedBy`). All check `hasAnyRole(actor, ATTENDANCE_ADMIN_ROLES)` else `ForbiddenException`.

- [ ] Specs: non-admin rejected for all four; edit keeps `segments` untouched; removed visits excluded from list; add requires the user to be the group's supervisor.

## Task 8: Attendance report endpoint

**Files:** create `session/attendance-report.service.ts` + spec, `domain/attendance-report.ts` (pure aggregation) + spec, DTO `AttendanceReportPayload { groupBy: 'student'|'instructor'; groupId?; teacherId?; from?; to? }`; pattern `academics.attendance.report`.

- [ ] Only admins, group supervisors (scoped), instructors (own sessions); others `ForbiddenException`. Aggregates in Mongo/by cursor, not via the capped list. Held = not cancelled and ended; rate = attended / held; instructors also count `notRecorded`.

## Task 9: Guards

- [ ] `markAttendance`, `markTeacherAttendance` guards → `READ SESSION` (authorization is `attendanceRights`). Update `session.controller.message.spec.ts`.

## Task 10: Client plumbing

**Files:** `lib/types/academics/academics.ts`, `lib/actions/academics/sessions.action.ts` (+ new `attendance.action.ts`), `lib/hooks/academics/use-academics.hook.ts`, `lib/data/constants/routes.constants.ts`.

- [ ] Types `IAttendanceRights`, `IAttendanceLogEntry`, `ISupervisorVisit`, `IAttendanceReport`; hooks `useSupervisorVisits`, `useAddSupervisorVisit`, `useEditSupervisorVisit`, `useRemoveSupervisorVisit`, `useAttendanceReport`; invalidate session queries on every attendance mutation.

## Task 11: Session page

**Files:** `sessions/[id]/__components/session-detail-screen.tsx`, `attendance-table.tsx` (+ tests), new `attendance-history.tsx`.

- [ ] Controls come only from `session.rights`; join-prompt when `studentsBlockedReason === 'INSTRUCTOR_NOT_ATTENDED'`; "Mark all present"; History collapsible; supervisor visits card (admins).

## Task 12: Attendance page

**Files:** `attendance/sessions/page.tsx`, `__components/sessions-attendance-screen.tsx` (tabs), new `students-attendance-tab.tsx`, `instructors-attendance-tab.tsx`, `supervisor-visits-tab.tsx`, `attendance-csv.ts`; `data.ts` sidebar roles.

- [ ] Tabs per role (§8); "Needs attention" filter; CSV; row clicks via `rowActionProps`.

## Task 13: Calendar

**Files:** `calendar/__components/academy-calendar.tsx`, `session-calendar-dialog.tsx`, `my-calendar/__components/my-calendar.tsx`.

- [ ] Attendance count and instructor warning on chips; group/instructor filters; popup edits in place from `rights`.

## Task 14: i18n and wrap-up

- [ ] en + ar strings; full targeted test pass (one job at a time); Notion tasks + monthly report; detailed commits.
