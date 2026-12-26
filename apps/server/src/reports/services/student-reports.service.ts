import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import mongoose, { FilterQuery, Model } from 'mongoose';
import { AttendanceStatus, SessionStatus, type ReportsPieSlice, type StudentDashboardReports } from '@darnozom/shared-types';
import { Group } from 'src/academics/group/entities/group.entity';
import { Session } from 'src/academics/session/entities/session.entity';
import { Enrollment } from 'src/enrollment/entities/enrollment.entity';
import { withNotDeletedFilter } from 'src/utils/soft-delete';
import { GetStudentReportsDto } from '../dto/get-student-reports.dto';
import { ReportsAggregationService } from './reports-aggregation.service';

@Injectable()
export class StudentReportsService {
  constructor(
    @InjectModel(Enrollment.name)
    private readonly enrollmentModel: Model<Enrollment>,
    @InjectModel(Group.name)
    private readonly groupModel: Model<Group>,
    @InjectModel(Session.name)
    private readonly sessionModel: Model<Session>,
    private readonly reportsAggregation: ReportsAggregationService
  ) {}

  async getDashboard(studentId: mongoose.Types.ObjectId, dto: GetStudentReportsDto, now: Date = new Date()): Promise<StudentDashboardReports> {
    const match: FilterQuery<Enrollment> = {
      userId: studentId,
      $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }],
    };
    if (dto.dateFrom || dto.dateTo) {
      match.enrolledAt = {};
      if (dto.dateFrom) {
        (match.enrolledAt as mongoose.FilterQuery<Date>).$gte = new Date(dto.dateFrom);
      }
      if (dto.dateTo) {
        (match.enrolledAt as mongoose.FilterQuery<Date>).$lte = new Date(dto.dateTo);
      }
    }
    if (dto.accessTypes?.length) {
      match.accessType = { $in: dto.accessTypes };
    }
    const [enrollments, attendanceDistribution] = await Promise.all([
      this.enrollmentModel.find(match).lean().exec(),
      this.groupSessionAttendance(studentId, dto, now),
    ]);
    const reports = this.reportsAggregation.aggregateStudentDashboard(enrollments as unknown as Enrollment[]);
    // Attendance comes from the sessions of the student's groups, not from the recorded-course enrollments.
    return { ...reports, attendanceDistribution };
  }

  /** The student's own marks in the held sessions (ended, not cancelled) of every group they are or were in. */
  private async groupSessionAttendance(studentId: mongoose.Types.ObjectId, dto: GetStudentReportsDto, now: Date): Promise<ReportsPieSlice[]> {
    const groups = await this.groupModel
      .find(withNotDeletedFilter({ 'students.studentId': studentId }))
      .select('_id')
      .lean<{ _id: mongoose.Types.ObjectId }[]>()
      .exec();
    if (groups.length === 0) return [];

    const startsAt: mongoose.FilterQuery<Date> = {};
    if (dto.dateFrom) startsAt.$gte = new Date(dto.dateFrom);
    if (dto.dateTo) startsAt.$lte = new Date(dto.dateTo);

    const sessions = await this.sessionModel
      .find({
        groupId: { $in: groups.map((group) => group._id) },
        'attendance.studentId': studentId,
        status: { $ne: SessionStatus.CANCELLED },
        endsAt: { $lte: now },
        ...(dto.dateFrom || dto.dateTo ? { startsAt } : {}),
      })
      .select('attendance.studentId attendance.status')
      .lean<{ attendance?: { studentId: mongoose.Types.ObjectId; status: AttendanceStatus }[] }[]>()
      .exec();
    return this.reportsAggregation.buildGroupSessionAttendanceDistribution(sessions, String(studentId));
  }
}
