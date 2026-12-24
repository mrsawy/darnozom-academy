# Group Session Attendance Review: Design

**Date:** 2026-12-24
**Builds on:** `2026-10-12-mvp-sp2-sessions-attendance-reports-design.md` (SP2) and `2026-10-12-mvp-sp5-supervision-design.md` (SP5).
**Scope authority:** the concept document's MVP list ("attendance, session reports …", "supervision"). Requested directly by the product owner on 2026-12-24.

## 1. Intent

Attendance for group sessions must be reliable and easy to use for every role that touches it:

- **Admins** see and correct everything, see attendance on the calendar, and get proper attendance reports.
- **Supervisors** own the groups they supervise. They have a calendar and an attendance tab for those groups, and they correct both student and instructor attendance.
- **Instructors** mark their students, but only once they themselves are recorded as present. They can never touch their own attendance.
- **Attendance is automatic.** Joining the session through the platform at the right time marks you as attended.
- **Supervisor visits** (when a supervisor joins a session) are tracked and editable, and only admins can see them.

## 2. Terms

| Term | Meaning |
|---|---|
| **Admin** | A user with `SUPER_ADMIN`, `ADMIN` or `PLATFORM_ADMIN`. New constant `ATTENDANCE_ADMIN_ROLES` in shared-types. **`MANAGER` is not an admin here.** |
| **Group supervisor** | A user holding the `SUPERVISOR` role whose id equals the group's `supervisorId`. |
| **Session instructor** | The user whose id equals the session's `teacherId`. |
| **Attended** | `PRESENT` or `LATE`. |
| **Join window** | From 60 minutes before `startsAt` until 60 minutes after `endsAt`. |

## 3. Goals

1. **G1. Join window.** Change `ATTENDANCE_OPEN_MINUTES_BEFORE` from 15 to 60 and `PRESENCE_GRACE_MINUTES` from 15 to 60. `AUTO_LATE_AFTER_MINUTES` stays at 10: a first join up to 10 minutes after the start is `PRESENT`, and a later one is `LATE`. Both count as attended.
2. **G2. Automatic attendance.** Joining through the platform's Join button already records `PRESENT`/`LATE` for students and for the instructor. This stays, with the timing fix in §5.3.
3. **G3. Edit rules.** One shared rule decides who can edit what (§4). The server enforces it, and the client renders from it.
4. **G4. Supervisor visit log.** Admins can see, add, edit and remove supervisor visits (§6).
5. **G5. Supervisor scope.** Supervisors see only the sessions of the groups they supervise (§7).
6. **G6. Attendance page and reports** for admins, supervisors and instructors, each scoped to what they may see (§8).
7. **G7. Attendance on the calendar** (§9).
8. **G8. Change history.** Every attendance change is recorded, so a correction is never silent (§5.4).

## 4. Edit rules

### 4.1 Matrix

| Actor | Student attendance | Instructor attendance | Supervisor visits |
|---|---|---|---|
| Admin | Any session in the org | Any session in the org | See, add, edit, remove |
| Group supervisor | Sessions of their groups | Sessions of their groups | No access, not even their own |
| Session instructor | Their own session, **only while their own instructor attendance is `PRESENT` or `LATE`** | **Never** | No access |
| Anyone else | No | No | No |

### 4.2 Timing (applies to every row above)

- Editing opens when the join window opens (60 minutes before the start).
- **There is no end limit.** Attendance stays editable after the session ends and after the report is submitted, with no time limit. This removes today's lock, where `markStudents` rejects `COMPLETED` sessions.
- Cancelled sessions can never be edited, because nothing was attended.

### 4.3 Self-edit

Nobody can set their own instructor attendance, admins included. An admin who teaches a session gets their instructor attendance from joining, or from another admin or the group supervisor. Builder's call: this keeps the rule to one line with no exceptions.

### 4.4 Removed shortcut

SP2 assumption A1 is removed: "an instructor marking students also marks the instructor `PRESENT`". Under the new rule the instructor must already be attended before they can mark anyone, so A1 can only ever undermine the self-edit ban.

**Consequence to show in the UI:** an instructor has to press Join before they can mark students, even when the class runs on an external meeting link (Join already opens that link). Until they do, the session page shows a clear prompt ("Join the session to start taking attendance") instead of disabled controls with no explanation.

### 4.5 One source of truth

Put a pure domain function in `academics/domain/attendance-rights.ts`:

```
attendanceRights(actor, session, group, now) → {
  canEditStudents, canEditInstructor,
  canSeeSupervisorVisits, canEditSupervisorVisits,
  studentsBlockedReason?   // e.g. INSTRUCTOR_NOT_ATTENDED, NOT_OPEN_YET, CANCELLED
}
```

- Every write endpoint calls it.
- `SessionDetailView` (and the calendar's session payload) returns it as `rights`.
- The client shows or hides controls only from `rights`, never by re-deriving roles.

**Guards.** `academics.sessions.markAttendance` and `academics.sessions.markTeacherAttendance` move to `READ SESSION` at the guard, with authorization done by `attendanceRights`. Supervisors are seeded with read-only SESSION access and that stays as it is. Today `markTeacherAttendance` requires `UPDATE GROUP`, which supervisors don't have.

## 5. Automatic attendance and history

### 5.1 Who is recorded on join

This stays as it is today:

- Students and the session instructor get attendance rows.
- Observers (a group supervisor or an admin joining) get a presence row with role `SUPERVISOR` and no attendance row.

### 5.2 Manual beats automatic

A manual mark always replaces an `AUTO` row. A join never overwrites a `MANUAL` row. (Unchanged.)

### 5.3 No-show sweep timing (bug fix)

Today `markNoShows` adds `AUTO` `ABSENT` rows when the session flips to `REPORT_PENDING` at `endsAt`. Joining is still allowed after that, but a later join cannot replace the absence, because `applyAutoAttendance` only writes where no row exists. With a 60-minute grace this gap gets worse.

- **Fix:** the sweep only handles sessions whose join window has closed (`endsAt + PRESENCE_GRACE_MINUTES <= now`).
- Its other conditions are unchanged: at least one student joined through the platform, and the sweep runs once (`autoAbsentAppliedAt`).
- **Defence in depth:** a join that finds an `AUTO` `ABSENT` row for the user replaces it with the join-derived status. A `MANUAL` row is never replaced.
- Instructors are **not** auto-marked absent. If an instructor never joined, their attendance stays "not recorded" and the reports flag it for the supervisor or an admin to resolve (§8). Reason: classes on external links would otherwise produce false absences.

### 5.4 Change history

Add `attendanceLog: [{ at, by, target: STUDENT | INSTRUCTOR, userId, from: status | null, to: status, source: AUTO | MANUAL, note? }]` on `Session`.

- Every write to `attendance` or `teacherAttendance` appends an entry, both automatic and manual.
- It is visible to admins, the group supervisor and the session instructor, on the session page as a collapsible "History" section.
- Supervisor-visit edits keep their own trail on the presence record (§6.2).

## 6. Supervisor visit log

### 6.1 Source

`SessionPresence` rows with `role: SUPERVISOR`, which joins already record today. The person is the group supervisor or an admin who joined to observe. Both appear in the log, labelled by person.

### 6.2 Editable without losing the raw log

Extend `SessionPresence` with:

- `source: AUTO | MANUAL`. Default `AUTO`. `MANUAL` means an admin added the visit by hand.
- `override?: { joinedAt, leftAt, note?, editedBy, editedAt }`. Reports use the override when it is present. The raw `segments` stay untouched.
- `removedAt?`, `removedBy?`. A soft remove: removed visits drop out of reports but remain in the database.

An admin can add a visit by hand for a supervisor who attended outside the platform. This creates a `MANUAL` presence row with role `SUPERVISOR` and a single segment `{ joinedAt, leftAt }`, for a session of a group that supervisor supervises.

### 6.3 Visibility

Admins only.

- `presenceFor` in `session-query.service.ts` currently returns every presence row to any `STAFF` audience, which includes supervisors. It must drop `SUPERVISOR` rows unless the viewer is an admin.
- The visit-log endpoints (list with filters for supervisor, group and dates; add; edit; remove) are admin-only.

### 6.4 Shown per visit

Supervisor, group, session number and date, joined at, left at, minutes in the session, source (automatic / edited / added by hand), and note.

## 7. Supervisor scope

- A user whose only org-wide reader role is `SUPERVISOR` gets a session scope limited to sessions of groups where `supervisorId` is them. Admins and accountants are unchanged.
- This affects every session list and detail they open: the calendar, the attendance page and the session page.
- If they also hold `INSTRUCTOR`, they additionally see the sessions they teach.
- The **group** scope and the SP5 supervision features (evaluations, tasks) are **not** changed. The builder must check every supervisor-facing consumer of `academics.sessions.findAll` / `findOne`, and confirm that evaluations and tasks don't depend on supervisors seeing all sessions.
- On the attendance page, the group filter for a supervisor lists only their groups.

## 8. Attendance page

One page (the existing `attendance/sessions` route becomes the page with tabs). Each tab's data comes from the server, already scoped to the viewer.

| Tab | Who sees it | Content |
|---|---|---|
| **Sessions** | Admins, supervisors, instructors | The existing per-session table plus filters (group, instructor, from/to, status) and a **"Needs attention"** filter: held sessions with instructor attendance not recorded, or students left unmarked. A row opens the session page. |
| **Students** | Admins, supervisors, instructors | One row per student: sessions, present, late, excused, absent, attendance rate. Filters: group, from/to. A row opens that student's session-by-session attendance. |
| **Instructors** | Admins, supervisors | One row per instructor: sessions, present, late, excused, absent, not recorded, rate. A row opens that instructor's sessions. |
| **Supervisor visits** | Admins only | The visit log (§6) with add, edit and remove. |

- The Students and Instructors tabs use a server-side aggregate endpoint (for example `academics.attendance.report` with `groupBy: student | instructor` and the filters). They must not use the session list, which caps at `LIST_LIMIT = 500`.
- Every tab can export what it shows to CSV.
- Summary cards at the top show totals for the current filters (the existing cards, kept).

## 9. Calendar

- The org calendar (`calendar/`) serves admins (all sessions) and supervisors (their groups, through §7). The instructor's `my-calendar` gets the same attendance indicators.
- Each session shows its time, group and session number, plus for held sessions:
  - an attendance count, attended / roster (e.g. `8/10`);
  - a warning mark when the instructor is absent or not recorded.
- Filters: group and instructor.
- The session popup lists students and the instructor with their statuses.
  - When `rights` allow, each status can be changed right there, in place.
  - Admins also see the session's supervisor visits.
  - There is a link to the full session page.

## 10. Session page

- The attendance table renders from `rights`. When the instructor isn't attended yet, it shows the "join to take attendance" prompt (§4.4).
- **"Mark all present"** sets every unmarked student to `PRESENT` in one action, which is the common case. Builder: add it if it doesn't already exist.
- There is a "History" section (§5.4).
- The instructor-attendance control is shown only when `canEditInstructor` is true.

## 11. Non-goals

- **Removing the `MANAGER` role.** This is a separate project that comes right after this one, with its own design, because it touches about 50 files and existing user accounts. This project adds no new `MANAGER` references. Managers lose attendance-edit rights here, because `ATTENDANCE_ADMIN_ROLES` excludes them.
- Pre-marking future sessions (for example an advance "excused").
- Automatically marking instructors absent.
- Automatic video-platform monitoring (phase 2 in the concept document).
- Changing supervisors' group scope or the SP5 evaluation and task flows.
- Re-checking certificates already awarded when attendance is edited afterwards.

## 12. Anti-goals

These count as failures even if everything else works:

- An instructor being able to change their own attendance by any path.
- Supervisor visits visible to anyone but admins, including the supervisor themselves.
- The UI showing an edit control that the server will reject, or hiding one it would allow.
- A correction leaving no trace of who changed what.

## 13. Approaches considered

1. **Build on the existing model (chosen).** Attendance stays inside `Session`. Supervisor visits reuse `SessionPresence`, with an override and soft-remove fields so the raw log is kept. One rights function serves every endpoint and screen. Nothing that reads attendance today (payroll, certificates, dashboards, the group grid) has to move.
2. **One new attendance collection for everyone.** Reports would be cleaner, but all existing data would have to migrate and every consumer would have to be rewritten. That is high risk for nothing the user would see.
3. **Supervisor visits in a separate store.** This separates raw and decided data, but two records would have to be kept in sync. Approach 1's override field gets the same separation inside one record.

## 14. Testing

- **Domain unit tests:** the full `attendanceRights` matrix (every role × instructor attended or not × session status × self-edit); the join window boundaries at 60/60 and the late threshold at 10; sweep timing after the grace ends; a join replacing `AUTO` `ABSENT` but not `MANUAL`; visit visibility.
- **Service tests:** supervisor scope on findAll/findOne; editing after `COMPLETED`; an instructor rejected when not attended; an instructor rejected on their own attendance; supervisor `SUPERVISOR` rows hidden from non-admins; history entries written on every change.
- **Client tests:** controls follow `rights`; the join prompt; tabs hidden by role.
- **i18n:** every new string in both `en.json` and `ar.json`.

## 15. Left to the builder

Component structure (following `ORGAN-PATTERN.md`), exact layouts, message-pattern names within the existing `academics.*` convention, any new indexes, and the CSV implementation.

## 16. Builder-check calls (settled 2026-12-24, no user decision needed)

Raised by the reviewer; each is my call and can be reversed on request.

1. **Roles outside the matrix (`MANAGER`, `ACCOUNTANT`, `SECRETARY`).** They keep exactly the read access they have today and gain nothing.
   - They see the Sessions tab read-only (accountants without notes, as today) and the calendar as today.
   - They get no Students, Instructors or Supervisor-visits tabs, no edit rights, and cannot call the new report endpoint.
   - `ATTENDANCE_ADMIN_ROLES` stays `SUPER_ADMIN`, `ADMIN`, `PLATFORM_ADMIN`.
   - Anyone who joins as an observer (an `ORG_WIDE_SUPERVISION_ROLES` member such as a manager) keeps being recorded with presence role `SUPERVISOR`. The visit log lists the person by name, so a manager's visit is visible to admins and attributable. When the manager role is removed in the follow-up project, those rows simply stop being created.
2. **Group attendance grid.** `GroupAttendanceService.matrix` is scoped too: a user whose only org-wide role is `SUPERVISOR` can read the grid only for groups they supervise, and gets `GROUP_NOT_FOUND` otherwise. This is a consequence of G5 (no leak through a side door). The group list and the rest of the group scope are unchanged.
3. **Report edit window.** Not touched. "No limit" applies to attendance only. The session report keeps its 24-hour edit window (`REPORT_EDIT_WINDOW_HOURS`), because it is a different artifact (payroll and certificates read it) and you did not ask for it. Flagged in the hand-over so you can say if you want it lifted too.

## 17. Changes made while building (2026-12-24)

- **Dropped: "a join replaces an `AUTO` `ABSENT`".** Section 14 listed it as a safety net. The no-show sweep now waits until `endsAt + 60 minutes`, which is exactly when the join window closes, so a person can no longer be swept absent while still able to join. The code path would never run, so it was not built.
- **Class size in lists.** `SessionView.rosterSize` (active students of the group) is sent to staff only, so the attendance page and calendar can show "8/10" and flag sessions with unrecorded students. Families never receive it.
- **History visibility.** `rights.canSeeHistory` is true for admins, the group's supervisor and the session's instructor; the attendance log is only attached when it is true.
- **Report tabs by role.** The client shows the Students tab to admins, supervisors and instructors, the Instructors tab to admins and supervisors, and the Supervisor visits tab to admins. This is only convenience: the server checks every request again.
- **Calendar.** Each held session shows `attended/classSize` and a warning when the instructor or some students are unrecorded; the popup holds the same attendance table as the session page (editable when `rights.canEditStudents`) and, for admins, the visit list. The instructor's own mark is still edited on the session page.
