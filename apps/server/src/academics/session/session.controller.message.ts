import { Controller } from '@nestjs/common';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { Actions, Subjects } from '@darnozom/shared-types';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { actorFromContext } from '../common/actor';
import { IdPayload } from '../common/payloads';
import { UpdateFollowUpPayload } from '../follow-up/dto/follow-up.dto';
import { FollowUpService } from '../follow-up/follow-up.service';
import { AttendanceReportPayload } from './dto/attendance-report.dto';
import { AddSupervisorVisitPayload, EditSupervisorVisitPayload, ListSupervisorVisitsPayload } from './dto/supervisor-visit.dto';
import {
  CancelSessionPayload,
  CreateSessionPayload,
  FindSessionsPayload,
  MarkAttendancePayload,
  ReportPayload,
  RescheduleSessionPayload,
  SetSessionCoursePayload,
  SupervisorReportPayload,
  TeacherAttendancePayload,
} from './dto/session.dto';
import { AttendanceReportService } from './attendance-report.service';
import { GroupStartService } from './group-start.service';
import { SessionAttendanceService } from './session-attendance.service';
import { SessionCompletionService } from './session-completion.service';
import { SessionCourseService } from './session-course.service';
import { SessionPresenceService } from './session-presence.service';
import { SessionQueryService } from './session-query.service';
import { SessionReportService } from './session-report.service';
import { SupervisorVisitsService } from './supervisor-visits.service';

@Controller()
@ApplyRpcErrorHandling
export class SessionControllerMessage {
  constructor(
    private readonly groupStart: GroupStartService,
    private readonly queries: SessionQueryService,
    private readonly attendance: SessionAttendanceService,
    private readonly presence: SessionPresenceService,
    private readonly completion: SessionCompletionService,
    private readonly reports: SessionReportService,
    private readonly followUps: FollowUpService,
    private readonly courses: SessionCourseService,
    private readonly visits: SupervisorVisitsService,
    private readonly attendanceReports: AttendanceReportService
  ) {}

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.start')
  start(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.groupStart.start(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.sessions.create')
  create(@Payload(new RpcValidationPipe()) payload: CreateSessionPayload, @Ctx() context: IUserContext) {
    return this.completion.create(actorFromContext(context), payload);
  }

  /** The session's teacher or a group editor; the service checks which. */
  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.setCourse')
  setCourse(@Payload(new RpcValidationPipe()) payload: SetSessionCoursePayload, @Ctx() context: IUserContext) {
    return this.courses.setCourse(actorFromContext(context), payload.id, payload.courseId ?? null);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.sessions.reschedule')
  reschedule(@Payload(new RpcValidationPipe()) payload: RescheduleSessionPayload, @Ctx() context: IUserContext) {
    return this.completion.reschedule(actorFromContext(context), payload.id, payload.startsAt, payload.endsAt);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.sessions.delete')
  delete(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.completion.delete(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.findAll')
  findAll(@Payload(new RpcValidationPipe()) payload: FindSessionsPayload, @Ctx() context: IUserContext) {
    return this.queries.findAll(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.findOne')
  findOne(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.queries.findOne(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.sessions.cancel')
  cancel(@Payload(new RpcValidationPipe()) payload: CancelSessionPayload, @Ctx() context: IUserContext) {
    return this.completion.cancel(actorFromContext(context), payload.id, payload.reason);
  }

  /** Who may edit is decided by `attendanceRights` in the service (admins, the group's supervisor, the session's attended instructor). */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.markAttendance')
  markAttendance(@Payload(new RpcValidationPipe()) payload: MarkAttendancePayload, @Ctx() context: IUserContext) {
    return this.attendance.markStudents(actorFromContext(context), payload.id, payload.entries);
  }

  /** Admins and the group's supervisor only, never the instructor themselves; decided by `attendanceRights` in the service. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.markTeacherAttendance')
  markTeacherAttendance(@Payload(new RpcValidationPipe()) payload: TeacherAttendancePayload, @Ctx() context: IUserContext) {
    return this.attendance.markTeacher(actorFromContext(context), payload.id, payload.status);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.submitReport')
  submitReport(@Payload(new RpcValidationPipe()) payload: ReportPayload, @Ctx() context: IUserContext) {
    return this.reports.submit(actorFromContext(context), payload.id, payload.data);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.editReport')
  editReport(@Payload(new RpcValidationPipe()) payload: ReportPayload, @Ctx() context: IUserContext) {
    return this.reports.edit(actorFromContext(context), payload.id, payload.data);
  }

  /** The group's supervisor, admins and managers; the service checks who (canEvaluate) and when. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.saveSupervisorReport')
  saveSupervisorReport(@Payload(new RpcValidationPipe()) payload: SupervisorReportPayload, @Ctx() context: IUserContext) {
    return this.reports.saveSupervisorReport(actorFromContext(context), payload.id, payload.text);
  }

  /** Attendance per student or per instructor; the service scopes it by role (admins, supervisors, instructors) and rejects the rest. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.attendance.report')
  attendanceReport(@Payload(new RpcValidationPipe()) payload: AttendanceReportPayload, @Ctx() context: IUserContext) {
    return this.attendanceReports.report(actorFromContext(context), payload);
  }

  /** The supervisor visit log is admin only; the service rejects everyone else. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.supervisorVisits.list')
  listSupervisorVisits(@Payload(new RpcValidationPipe()) payload: ListSupervisorVisitsPayload, @Ctx() context: IUserContext) {
    return this.visits.list(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.supervisorVisits.add')
  addSupervisorVisit(@Payload(new RpcValidationPipe()) payload: AddSupervisorVisitPayload, @Ctx() context: IUserContext) {
    return this.visits.add(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.supervisorVisits.edit')
  editSupervisorVisit(@Payload(new RpcValidationPipe()) payload: EditSupervisorVisitPayload, @Ctx() context: IUserContext) {
    return this.visits.edit(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.supervisorVisits.remove')
  removeSupervisorVisit(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.visits.remove(actorFromContext(context), payload.id);
  }

  /** Any participant (session teacher or active student); the service rejects everyone else. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.join')
  join(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.presence.join(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.heartbeat')
  heartbeat(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.presence.heartbeat(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.SESSION })
  @MessagePattern('academics.sessions.leave')
  leave(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.presence.leave(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.followUps.list')
  listFollowUps(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.followUps.list(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.followUps.update')
  updateFollowUp(@Payload(new RpcValidationPipe()) payload: UpdateFollowUpPayload, @Ctx() context: IUserContext) {
    return this.followUps.update(actorFromContext(context), payload.id, payload.data);
  }
}
