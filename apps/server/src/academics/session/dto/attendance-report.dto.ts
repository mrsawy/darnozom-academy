import { IsDateString, IsIn, IsMongoId, IsOptional } from 'class-validator';

export const ATTENDANCE_REPORT_GROUPINGS = ['student', 'instructor'] as const;
export type AttendanceReportGrouping = (typeof ATTENDANCE_REPORT_GROUPINGS)[number];

export class AttendanceReportPayload {
  @IsIn(ATTENDANCE_REPORT_GROUPINGS)
  groupBy!: AttendanceReportGrouping;

  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @IsOptional()
  @IsMongoId()
  teacherId?: string;

  /** Inclusive lower bound on the session start. */
  @IsOptional()
  @IsDateString()
  from?: string;

  /** Exclusive upper bound on the session start. */
  @IsOptional()
  @IsDateString()
  to?: string;
}
