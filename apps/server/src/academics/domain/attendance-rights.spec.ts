import { AttendanceStatus, Roles, SessionStatus } from '@darnozom/shared-types';
import { attendanceRights } from './attendance-rights';

const START = new Date('2026-12-24T14:00:00Z');
const END = new Date('2026-12-24T15:00:00Z');
const during = new Date('2026-12-24T14:10:00Z');
const afterEnd = new Date('2026-12-26T10:00:00Z');
const justOpen = new Date('2026-12-24T13:00:00Z');
const tooEarly = new Date('2026-12-24T12:59:00Z');

const TEACHER = 't1';
const SUPERVISOR = 's1';
const group = { supervisorId: SUPERVISOR };

const actor = (roleName: Roles, _id: string, additionalRoles: Roles[] = []) => ({ _id, roleName, additionalRoles });
const admin = actor(Roles.ADMIN, 'a1');
const superAdmin = actor(Roles.SUPER_ADMIN, 'a2');
const groupSupervisor = actor(Roles.SUPERVISOR, SUPERVISOR);
const otherSupervisor = actor(Roles.SUPERVISOR, 's2');
const instructor = actor(Roles.INSTRUCTOR, TEACHER);
const otherInstructor = actor(Roles.INSTRUCTOR, 't2');
const manager = actor(Roles.MANAGER, 'm1');
const accountant = actor(Roles.ACCOUNTANT, 'ac1');
const student = actor(Roles.STUDENT, 'st1');

const session = (over: Record<string, unknown> = {}) => ({
  teacherId: TEACHER,
  status: SessionStatus.SCHEDULED,
  startsAt: START,
  endsAt: END,
  teacherAttendance: null as AttendanceStatus | null,
  ...over,
});

const rights = (a: ReturnType<typeof actor>, s = session(), now = during, g: { supervisorId?: unknown } | null = group) =>
  attendanceRights({ actor: a, session: s, group: g, now });

describe('attendanceRights: admins', () => {
  it.each([admin, superAdmin, actor(Roles.PLATFORM_ADMIN, 'a3')])('lets %# edit students and the instructor', (who) => {
    const r = rights(who);
    expect(r).toMatchObject({ canEditStudents: true, canEditInstructor: true, canSeeSupervisorVisits: true, canEditSupervisorVisits: true });
  });

  it('can edit after the session ended and after the report was submitted, with no time limit', () => {
    expect(rights(admin, session({ status: SessionStatus.COMPLETED }), afterEnd)).toMatchObject({ canEditStudents: true, canEditInstructor: true });
    expect(rights(admin, session({ status: SessionStatus.REPORT_PENDING }), afterEnd)).toMatchObject({ canEditStudents: true, canEditInstructor: true });
  });

  it('cannot edit before the 60-minute window opens, and can exactly at its start', () => {
    expect(rights(admin, session(), tooEarly)).toMatchObject({ canEditStudents: false, canEditInstructor: false, studentsBlockedReason: 'NOT_OPEN_YET' });
    expect(rights(admin, session(), justOpen)).toMatchObject({ canEditStudents: true, canEditInstructor: true });
  });

  it('cannot edit a cancelled session, but still sees the visit log', () => {
    expect(rights(admin, session({ status: SessionStatus.CANCELLED }))).toMatchObject({
      canEditStudents: false,
      canEditInstructor: false,
      studentsBlockedReason: 'CANCELLED',
      canSeeSupervisorVisits: true,
    });
  });

  it('never edits their own instructor attendance when they teach the session, but still edits the students', () => {
    const r = rights(admin, session({ teacherId: admin._id }));
    expect(r.canEditInstructor).toBe(false);
    expect(r.instructorBlockedReason).toBe('SELF');
    expect(r.canEditStudents).toBe(true);
  });
});

describe('attendanceRights: group supervisor', () => {
  it('edits students and the instructor of a group they supervise, even after completion', () => {
    expect(rights(groupSupervisor)).toMatchObject({ canEditStudents: true, canEditInstructor: true });
    expect(rights(groupSupervisor, session({ status: SessionStatus.COMPLETED }), afterEnd)).toMatchObject({ canEditStudents: true, canEditInstructor: true });
  });

  it('never sees or edits supervisor visits, not even their own', () => {
    expect(rights(groupSupervisor)).toMatchObject({ canSeeSupervisorVisits: false, canEditSupervisorVisits: false });
  });

  it('has no rights on a group they do not supervise', () => {
    expect(rights(otherSupervisor)).toMatchObject({ canEditStudents: false, canEditInstructor: false, studentsBlockedReason: 'NOT_ALLOWED' });
  });

  it('has no rights when the group has no supervisor', () => {
    expect(rights(groupSupervisor, session(), during, { supervisorId: null }).canEditStudents).toBe(false);
    expect(rights(groupSupervisor, session(), during, null).canEditStudents).toBe(false);
  });

  it('cannot edit their own attendance when they also teach the session', () => {
    const both = actor(Roles.SUPERVISOR, SUPERVISOR, [Roles.INSTRUCTOR]);
    const r = rights(both, session({ teacherId: SUPERVISOR }));
    expect(r.canEditInstructor).toBe(false);
    expect(r.instructorBlockedReason).toBe('SELF');
    expect(r.canEditStudents).toBe(true);
  });

  it('cannot edit a cancelled session', () => {
    expect(rights(groupSupervisor, session({ status: SessionStatus.CANCELLED })).canEditStudents).toBe(false);
  });
});

describe('attendanceRights: session instructor', () => {
  it.each([AttendanceStatus.PRESENT, AttendanceStatus.LATE])('may edit students once their own attendance is %s', (status) => {
    expect(rights(instructor, session({ teacherAttendance: status }))).toMatchObject({ canEditStudents: true });
  });

  it.each([null, AttendanceStatus.ABSENT, AttendanceStatus.EXCUSED])('may not edit students while their own attendance is %s', (status) => {
    expect(rights(instructor, session({ teacherAttendance: status }))).toMatchObject({
      canEditStudents: false,
      studentsBlockedReason: 'INSTRUCTOR_NOT_ATTENDED',
    });
  });

  it('can never edit their own attendance, even when attended', () => {
    const r = rights(instructor, session({ teacherAttendance: AttendanceStatus.PRESENT }));
    expect(r.canEditInstructor).toBe(false);
    expect(r.instructorBlockedReason).toBe('SELF');
  });

  it('keeps editing students after the report is submitted and the session completed, with no time limit', () => {
    const r = rights(instructor, session({ status: SessionStatus.COMPLETED, teacherAttendance: AttendanceStatus.PRESENT }), afterEnd);
    expect(r.canEditStudents).toBe(true);
  });

  it('cannot edit before the window opens or when cancelled', () => {
    expect(rights(instructor, session({ teacherAttendance: AttendanceStatus.PRESENT }), tooEarly).studentsBlockedReason).toBe('NOT_OPEN_YET');
    expect(rights(instructor, session({ status: SessionStatus.CANCELLED, teacherAttendance: AttendanceStatus.PRESENT })).studentsBlockedReason).toBe('CANCELLED');
  });

  it('cannot see supervisor visits', () => {
    expect(rights(instructor).canSeeSupervisorVisits).toBe(false);
  });

  it('has nothing on a session taught by someone else', () => {
    expect(rights(otherInstructor, session({ teacherAttendance: AttendanceStatus.PRESENT }))).toMatchObject({
      canEditStudents: false,
      canEditInstructor: false,
      studentsBlockedReason: 'NOT_ALLOWED',
    });
  });
});

describe('attendanceRights: everyone else', () => {
  it.each([manager, accountant, student])('%# gets no edit rights and no visit log', (who) => {
    expect(rights(who, session({ teacherAttendance: AttendanceStatus.PRESENT }))).toMatchObject({
      canEditStudents: false,
      canEditInstructor: false,
      canSeeSupervisorVisits: false,
      canEditSupervisorVisits: false,
    });
  });
});

describe('attendanceRights: history visibility', () => {
  it('is readable by admins, the group supervisor and the session instructor only, whatever the session state', () => {
    for (const who of [admin, groupSupervisor, instructor]) {
      expect(rights(who, session({ status: SessionStatus.CANCELLED })).canSeeHistory).toBe(true);
    }
    for (const who of [otherSupervisor, otherInstructor, manager, accountant, student]) {
      expect(rights(who).canSeeHistory).toBe(false);
    }
  });
});
