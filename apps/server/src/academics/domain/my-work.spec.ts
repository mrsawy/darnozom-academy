import { AttendanceStatus, MyWorkKind, MyWorkUrgency, ReadinessKey, SessionStatus } from '@darnozom/shared-types';
import {
  buildInstructorItems,
  buildStudentItems,
  buildSupervisorItems,
  countByUrgency,
  instructorSelfAttendance,
  studentSelfAttendance,
  supervisorGroupsAttendance,
  WorkContext,
  WorkSession,
} from './my-work';

const NOW = new Date('2026-12-24T12:00:00Z');
const H = 3_600_000;
const at = (hoursFromNow: number) => new Date(NOW.getTime() + hoursFromNow * H);

const session = (over: Partial<WorkSession> & { _id: string }): WorkSession => ({
  groupId: 'g1',
  teacherId: 'teacher',
  sequence: 3,
  startsAt: at(-26),
  endsAt: at(-25),
  status: SessionStatus.COMPLETED,
  teacherAttendance: AttendanceStatus.PRESENT,
  attendance: [
    { studentId: 'amal', status: AttendanceStatus.PRESENT },
    { studentId: 'bilal', status: AttendanceStatus.PRESENT },
  ],
  report: null,
  supervisorReportAuthors: [],
  ...over,
});

const context = (): WorkContext => ({
  now: NOW,
  groupNames: new Map([['g1', 'Quran · L1']]),
  rosters: new Map([['g1', ['amal', 'bilal']]]),
  supervisors: new Map([['g1', 'sup']]),
  people: new Map([
    ['amal', 'Amal'],
    ['bilal', 'Bilal'],
    ['teacher', 'Tarek'],
    ['sup', 'Sara'],
  ]),
});

const kinds = (items: { kind: MyWorkKind }[]) => items.map((entry) => entry.kind);

describe('buildInstructorItems', () => {
  it('asks to join a session in the join window, as NOW, with the roster facts', () => {
    const live = session({ _id: 's1', startsAt: at(0.5), endsAt: at(1.5), status: SessionStatus.SCHEDULED, teacherAttendance: null, attendance: [] });
    const [entry] = buildInstructorItems('teacher', [live], [], context());
    expect(entry.kind).toBe(MyWorkKind.INSTRUCTOR_JOIN_SESSION);
    expect(entry.urgency).toBe(MyWorkUrgency.NOW);
    expect(entry.details).toMatchObject({ canJoinNow: true, rosterSize: 2, markedCount: 0, unmarkedStudents: ['Amal', 'Bilal'] });
  });

  it('lists a session later today as TODAY with the join window still closed', () => {
    const later = session({ _id: 's1', startsAt: at(5), endsAt: at(6), status: SessionStatus.SCHEDULED, teacherAttendance: null, attendance: [] });
    const [entry] = buildInstructorItems('teacher', [later], [], context());
    expect(entry.urgency).toBe(MyWorkUrgency.TODAY);
    expect(entry.details.canJoinNow).toBe(false);
  });

  it('asks to take attendance once the instructor is attended and students are unmarked', () => {
    const live = session({
      _id: 's1',
      startsAt: at(-0.25),
      endsAt: at(0.75),
      status: SessionStatus.SCHEDULED,
      attendance: [{ studentId: 'amal', status: AttendanceStatus.PRESENT }],
    });
    const items = buildInstructorItems('teacher', [live], [], context());
    expect(kinds(items)).toEqual([MyWorkKind.INSTRUCTOR_TAKE_ATTENDANCE]);
    expect(items[0].details.unmarkedStudents).toEqual(['Bilal']);
  });

  it('flags an ended session with no report and missing marks as overdue report and attendance', () => {
    const ended = session({ _id: 's1', status: SessionStatus.REPORT_PENDING, attendance: [{ studentId: 'amal', status: AttendanceStatus.PRESENT }] });
    const items = buildInstructorItems('teacher', [ended], [], context());
    expect(kinds(items).toSorted()).toEqual([MyWorkKind.INSTRUCTOR_SUBMIT_REPORT, MyWorkKind.INSTRUCTOR_TAKE_ATTENDANCE].toSorted());
    expect(items.every((entry) => entry.urgency === MyWorkUrgency.OVERDUE)).toBe(true);
    const report = items.find((entry) => entry.kind === MyWorkKind.INSTRUCTOR_SUBMIT_REPORT);
    expect(report?.details).toMatchObject({ studentsToScore: 2, attendanceComplete: false, hoursSinceEnd: 25 });
  });

  it('tells the instructor to ask the supervisor when their own attendance was never recorded', () => {
    const ended = session({ _id: 's1', teacherAttendance: null });
    const [entry] = buildInstructorItems('teacher', [ended], [], context());
    expect(entry.kind).toBe(MyWorkKind.INSTRUCTOR_ATTENDANCE_NOT_RECORDED);
    expect(entry.details.authorName).toBe('Sara');
  });

  it('lists nothing for a completed session with full attendance, nor for cancelled or other teachers’ sessions', () => {
    const done = session({ _id: 's1' });
    const cancelled = session({ _id: 's2', status: SessionStatus.CANCELLED, teacherAttendance: null });
    const other = session({ _id: 's3', teacherId: 'someone', status: SessionStatus.REPORT_PENDING });
    expect(buildInstructorItems('teacher', [done, cancelled, other], [], context())).toEqual([]);
  });

  it('lists sessions in the coming week as UPCOMING and drops those further out', () => {
    const nextWeek = session({
      _id: 's1',
      startsAt: at(48),
      endsAt: at(49),
      status: SessionStatus.SCHEDULED,
      teacherAttendance: null,
      attendance: [],
    });
    const farAway = session({
      _id: 's2',
      startsAt: at(24 * 10),
      endsAt: at(24 * 10 + 1),
      status: SessionStatus.SCHEDULED,
      teacherAttendance: null,
      attendance: [],
    });
    const items = buildInstructorItems('teacher', [nextWeek, farAway], [], context());
    expect(items.map((entry) => [entry.kind, entry.urgency])).toEqual([[MyWorkKind.INSTRUCTOR_UPCOMING_SESSION, MyWorkUrgency.UPCOMING]]);
  });

  it('shows recent supervisor evaluations with their average and author', () => {
    const items = buildInstructorItems(
      'teacher',
      [session({ _id: 's1' })],
      [
        {
          _id: 'e1',
          sessionId: 's1',
          groupId: 'g1',
          supervisorId: 'sup',
          createdAt: at(-2),
          scores: { commitment: 4, teaching: 5, pedagogy: 3, contentAdherence: 4, technicalQuality: 5 },
        },
      ],
      context()
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: MyWorkKind.INSTRUCTOR_NEW_EVALUATION, urgency: MyWorkUrgency.INFO, sessionSequence: 3 });
    expect(items[0].details).toMatchObject({ average: 4.2, authorName: 'Sara' });
  });
});

describe('buildSupervisorItems', () => {
  it('asks to evaluate a held session not yet evaluated, and skips evaluated ones', () => {
    const a = session({ _id: 's1' });
    const b = session({ _id: 's2' });
    const items = buildSupervisorItems('sup', [a, b], new Set(['s2']), [], context());
    expect(items.map((entry) => [entry.kind, entry.sessionId])).toEqual([[MyWorkKind.SUPERVISOR_EVALUATE_SESSION, 's1']]);
    expect(items[0].teacherName).toBe('Tarek');
  });

  it('raises attendance gaps only after the join window closed', () => {
    const fresh = session({ _id: 's1', startsAt: at(-1.5), endsAt: at(-0.5), teacherAttendance: null, attendance: [] });
    const old = session({ _id: 's2', teacherAttendance: null, attendance: [] });
    const items = buildSupervisorItems('sup', [fresh, old], new Set(['s1', 's2']), [], context());
    expect(items.map((entry) => [entry.kind, entry.sessionId])).toEqual(
      expect.arrayContaining([
        [MyWorkKind.SUPERVISOR_RECORD_INSTRUCTOR_ATTENDANCE, 's2'],
        [MyWorkKind.SUPERVISOR_COMPLETE_STUDENT_ATTENDANCE, 's2'],
      ])
    );
    expect(items.some((entry) => entry.sessionId === 's1')).toBe(false);
  });

  it('chases a missing report and lists today’s sessions to observe', () => {
    const pending = session({ _id: 's1', status: SessionStatus.REPORT_PENDING });
    const live = session({ _id: 's2', startsAt: at(-0.2), endsAt: at(0.8), status: SessionStatus.SCHEDULED, attendance: [] });
    const items = buildSupervisorItems('sup', [pending, live], new Set(['s1']), [], context());
    expect(items.map((entry) => [entry.kind, entry.urgency])).toEqual([
      [MyWorkKind.SUPERVISOR_OBSERVE_SESSION, MyWorkUrgency.NOW],
      [MyWorkKind.SUPERVISOR_FOLLOW_UP_REPORT, MyWorkUrgency.PENDING],
    ]);
  });

  it('ignores sessions the supervisor teaches and groups they do not supervise', () => {
    const own = session({ _id: 's1', teacherId: 'sup' });
    const elsewhere = session({ _id: 's2', groupId: 'g2' });
    expect(buildSupervisorItems('sup', [own, elsewhere], new Set(), [], context())).toEqual([]);
  });

  it('turns pre-start tasks into items, overdue once their due date passed', () => {
    const items = buildSupervisorItems(
      'sup',
      [],
      new Set(),
      [
        { _id: 't1', groupId: 'g1', groupName: 'Quran · L1', readinessKey: ReadinessKey.TEACHER_ASSIGNED, escalationLevel: 1, dueAt: at(-3) },
        { _id: 't2', groupId: 'g1', groupName: 'Quran · L1', readinessKey: ReadinessKey.TEACHER_ASSIGNED, escalationLevel: 0, dueAt: at(30) },
      ],
      context()
    );
    expect(items.map((entry) => entry.urgency)).toEqual([MyWorkUrgency.OVERDUE, MyWorkUrgency.PENDING]);
    expect(items[0].details).toMatchObject({ taskId: 't1', escalationLevel: 1 });
  });
});

describe('buildStudentItems', () => {
  it('asks to join today until the student has a mark', () => {
    const live = session({ _id: 's1', startsAt: at(0.5), endsAt: at(1.5), status: SessionStatus.SCHEDULED, attendance: [] });
    const joined = session({
      _id: 's2',
      startsAt: at(-0.2),
      endsAt: at(0.8),
      status: SessionStatus.SCHEDULED,
      attendance: [{ studentId: 'amal', status: AttendanceStatus.PRESENT }],
    });
    const items = buildStudentItems('amal', [live, joined], context());
    expect(items.map((entry) => [entry.kind, entry.sessionId, entry.urgency])).toEqual([[MyWorkKind.STUDENT_JOIN_SESSION, 's1', MyWorkUrgency.NOW]]);
  });

  it('shows recent absences and recent feedback with the four scores', () => {
    const missed = session({ _id: 's1', attendance: [{ studentId: 'amal', status: AttendanceStatus.ABSENT }] });
    const scored = session({
      _id: 's2',
      report: {
        submittedAt: at(-20),
        evaluations: [{ studentId: 'amal', participation: 5, understanding: 4, behavior: 5, homework: 3, note: 'Revise surah' }],
      },
    });
    const items = buildStudentItems('amal', [missed, scored], context());
    expect(kinds(items).toSorted()).toEqual([MyWorkKind.STUDENT_MISSED_SESSION, MyWorkKind.STUDENT_NEW_FEEDBACK].toSorted());
    const feedback = items.find((entry) => entry.kind === MyWorkKind.STUDENT_NEW_FEEDBACK);
    expect(feedback?.details).toMatchObject({
      average: 4.3,
      note: 'Revise surah',
      scores: { participation: 5, understanding: 4, behavior: 5, homework: 3 },
    });
  });
});

describe('attendance summaries and counts', () => {
  const sessions = [
    session({ _id: 's1', attendance: [{ studentId: 'amal', status: AttendanceStatus.PRESENT }] }),
    session({
      _id: 's2',
      startsAt: at(-50),
      endsAt: at(-49),
      teacherAttendance: AttendanceStatus.LATE,
      attendance: [{ studentId: 'amal', status: AttendanceStatus.ABSENT }],
    }),
  ];

  it('counts the instructor’s own attendance', () => {
    expect(instructorSelfAttendance('teacher', sessions, NOW)).toMatchObject({ sessions: 2, present: 1, late: 1, rate: 1 });
  });

  it('counts the student’s own attendance', () => {
    expect(studentSelfAttendance('amal', sessions, NOW)).toMatchObject({ sessions: 2, present: 1, absent: 1, rate: 0.5 });
  });

  it('totals students and instructors across supervised groups, counting unmarked roster students as not recorded', () => {
    const totals = supervisorGroupsAttendance(sessions, new Map([['g1', ['amal', 'bilal']]]), NOW);
    expect(totals.students).toMatchObject({ sessions: 4, present: 1, absent: 1, notRecorded: 2 });
    expect(totals.instructors).toMatchObject({ sessions: 2, present: 1, late: 1 });
  });

  it('counts items per urgency', () => {
    const items = buildInstructorItems('teacher', [session({ _id: 's1', status: SessionStatus.REPORT_PENDING })], [], context());
    expect(countByUrgency(items)).toMatchObject({ OVERDUE: 1, NOW: 0, INFO: 0 });
  });
});
