import { allocateSessions, assignOpenSessions, buildCurriculum, courseForPositions } from './course-distribution';

describe('allocateSessions', () => {
  it('keeps the suggested counts when the total equals their sum', () => {
    expect(allocateSessions(20, [10, 6, 4])).toEqual([10, 6, 4]);
  });

  it('scales in proportion when the total changes', () => {
    expect(allocateSessions(30, [10, 6, 4])).toEqual([15, 9, 6]);
  });

  it('always adds up to the total, extra sessions going to the largest remainders', () => {
    const parts = allocateSessions(7, [1, 1, 1]);
    expect(parts).toEqual([3, 2, 2]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(7);
  });

  it('splits equally when no course has a suggested count', () => {
    expect(allocateSessions(6, [0, 0, 0])).toEqual([2, 2, 2]);
  });

  it('gives nothing to a course without a suggestion when others have one', () => {
    expect(allocateSessions(10, [5, 0])).toEqual([10, 0]);
  });

  it('handles no courses and a zero total', () => {
    expect(allocateSessions(5, [])).toEqual([]);
    expect(allocateSessions(0, [3, 2])).toEqual([0, 0]);
  });
});

describe('courseForPositions', () => {
  it('lays the courses out as contiguous blocks', () => {
    expect(
      courseForPositions(
        [
          { courseId: 'A', sessionCount: 2 },
          { courseId: 'B', sessionCount: 2 },
          { courseId: 'C', sessionCount: 2 },
        ],
        6
      )
    ).toEqual(['A', 'A', 'B', 'B', 'C', 'C']);
  });

  it('leaves positions past the curriculum empty and cuts extra ones', () => {
    expect(courseForPositions([{ courseId: 'A', sessionCount: 1 }], 3)).toEqual(['A', null, null]);
    expect(courseForPositions([{ courseId: 'A', sessionCount: 5 }], 2)).toEqual(['A', 'A']);
  });
});

describe('buildCurriculum', () => {
  const courses = [
    { courseId: 'A', suggestedSessions: 10 },
    { courseId: 'B', suggestedSessions: 6 },
    { courseId: 'C', suggestedSessions: 4 },
  ];

  it('defaults the total to the sum of the suggested counts', () => {
    expect(buildCurriculum(courses)).toEqual({
      totalSessions: 20,
      courses: [
        { courseId: 'A', order: 1, sessionCount: 10 },
        { courseId: 'B', order: 2, sessionCount: 6 },
        { courseId: 'C', order: 3, sessionCount: 4 },
      ],
    });
  });

  it('splits an edited total in proportion', () => {
    expect(buildCurriculum(courses, 30).courses.map((c) => c.sessionCount)).toEqual([15, 9, 6]);
  });
});

describe('assignOpenSessions', () => {
  const curriculum = [
    { courseId: 'A', sessionCount: 2 },
    { courseId: 'B', sessionCount: 2 },
    { courseId: 'C', sessionCount: 2 },
  ];

  it('continues where the held sessions stopped', () => {
    expect(assignOpenSessions(curriculum, ['A', 'A', 'B'], 3)).toEqual(['B', 'C', 'C']);
  });

  it('never repeats a finished course after a reorder', () => {
    const reordered = [curriculum[1], curriculum[0], curriculum[2]];
    expect(assignOpenSessions(reordered, ['A', 'A'], 4)).toEqual(['B', 'B', 'C', 'C']);
  });

  it('counts sessions set by hand against their course', () => {
    expect(assignOpenSessions(curriculum, ['C'], 5)).toEqual(['A', 'A', 'B', 'B', 'C']);
  });

  it('gives open sessions past the curriculum the last course', () => {
    expect(assignOpenSessions([{ courseId: 'A', sessionCount: 1 }], [], 3)).toEqual(['A', 'A', 'A']);
    expect(assignOpenSessions([], [], 2)).toEqual([null, null]);
  });
});

describe('buildCurriculum defaults', () => {
  it('gives a course without a suggested count the default instead of none', () => {
    const { courses, totalSessions } = buildCurriculum([
      { courseId: 'a', suggestedSessions: 8 },
      { courseId: 'b', suggestedSessions: null },
    ]);
    expect(courses.map((c) => c.sessionCount)).toEqual([8, 4]);
    expect(totalSessions).toBe(12);
  });
});
