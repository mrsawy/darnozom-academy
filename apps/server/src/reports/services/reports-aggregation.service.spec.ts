import { AttendanceStatus } from '@darnozom/shared-types';
import { ReportsAggregationService } from './reports-aggregation.service';

const ME = 'student-1';
const mark = (studentId: string, status: AttendanceStatus) => ({ studentId, status });

describe('ReportsAggregationService.buildGroupSessionAttendanceDistribution', () => {
  const service = new ReportsAggregationService();

  it("counts only this student's marks, as attended / late / excused / absent slices", () => {
    const slices = service.buildGroupSessionAttendanceDistribution(
      [
        { attendance: [mark(ME, AttendanceStatus.PRESENT), mark('other', AttendanceStatus.ABSENT)] },
        { attendance: [mark(ME, AttendanceStatus.PRESENT)] },
        { attendance: [mark(ME, AttendanceStatus.LATE)] },
        { attendance: [mark(ME, AttendanceStatus.ABSENT)] },
        { attendance: [mark('other', AttendanceStatus.EXCUSED)] },
      ],
      ME
    );
    expect(slices).toEqual([
      { key: 'attended', label: 'attended', value: 2 },
      { key: 'absent', label: 'absent', value: 1 },
      { key: 'late', label: 'late', value: 1 },
    ]);
  });

  it('returns no slices when the student has no marks', () => {
    expect(service.buildGroupSessionAttendanceDistribution([{ attendance: [] }], ME)).toEqual([]);
  });
});
