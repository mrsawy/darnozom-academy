import { Controller } from '@nestjs/common';
import { Ctx, MessagePattern, Payload } from '@nestjs/microservices';
import { Actions, Subjects } from '@darnozom/shared-types';
import { RequirePermissionsGuard } from 'src/role/permission.decorator';
import { RpcValidationPipe } from 'src/utils/RpcValidationPipe';
import { ApplyRpcErrorHandling } from 'src/utils/docerators/error-handeling/class/ApplyRpcErrorHandling.decorator';
import { IUserContext } from 'src/utils/types/IUserContext.interface';
import { actorFromContext } from '../common/actor';
import { IdPayload } from '../common/payloads';
import {
  AssignTeacherPayload,
  CancelGroupPayload,
  ContentSentPayload,
  CreateGroupDto,
  FindGroupsPagePayload,
  FindGroupsPayload,
  GroupStudentPayload,
  SearchGroupStudentsPayload,
  RedistributeGroupCoursesPayload,
  SetGroupCoursesPayload,
  SetPlannedSessionsPayload,
  SetFinalResultPayload,
  StudentCandidatesPayload,
  UpdateGroupPayload,
  WhatsappPayload,
} from './dto/group.dto';
import { GroupAttendanceService } from './group-attendance.service';
import { GroupCurriculumService } from './group-curriculum.service';
import { GroupStudentsService } from './group-students.service';
import { GroupTeacherService } from './group-teacher.service';
import { GroupService } from './group.service';

@Controller()
@ApplyRpcErrorHandling
export class GroupControllerMessage {
  constructor(
    private readonly groupService: GroupService,
    private readonly groupStudents: GroupStudentsService,
    private readonly groupTeacher: GroupTeacherService,
    private readonly groupAttendance: GroupAttendanceService,
    private readonly curriculum: GroupCurriculumService
  ) {}

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.findAll')
  findAll(@Payload(new RpcValidationPipe()) payload: FindGroupsPayload, @Ctx() context: IUserContext) {
    return this.groupService.findAll(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.findPage')
  findPage(@Payload(new RpcValidationPipe()) payload: FindGroupsPagePayload, @Ctx() context: IUserContext) {
    return this.groupService.findPage(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.filterTeachers')
  filterTeachers(@Ctx() context: IUserContext) {
    return this.groupService.filterTeachers(actorFromContext(context));
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.searchStudents')
  searchStudents(@Payload(new RpcValidationPipe()) payload: SearchGroupStudentsPayload, @Ctx() context: IUserContext) {
    return this.groupService.searchStudents(actorFromContext(context), payload.q ?? '');
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.findOne')
  findOne(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.groupService.findOne(actorFromContext(context), payload.id);
  }

  /** Attendance grid (students x sessions); the service limits it to organization staff and the group's own teacher. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.attendanceMatrix')
  attendanceMatrix(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.groupAttendance.matrix(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.CREATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.create')
  create(@Payload(new RpcValidationPipe()) payload: CreateGroupDto, @Ctx() context: IUserContext) {
    return this.groupService.create(actorFromContext(context), payload);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.update')
  update(@Payload(new RpcValidationPipe()) payload: UpdateGroupPayload, @Ctx() context: IUserContext) {
    return this.groupService.update(actorFromContext(context), payload.id, payload.data);
  }

  /** The group's teacher or a group editor; the service checks which. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.setCourses')
  setCourses(@Payload(new RpcValidationPipe()) payload: SetGroupCoursesPayload, @Ctx() context: IUserContext) {
    return this.curriculum.setCourses(actorFromContext(context), payload.id, payload.courses);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.setPlannedSessions')
  setPlannedSessions(@Payload(new RpcValidationPipe()) payload: SetPlannedSessionsPayload, @Ctx() context: IUserContext) {
    return this.curriculum.setPlannedSessions(actorFromContext(context), payload.id, payload.sessions);
  }

  /** The group's teacher or a group editor; the service checks which. */
  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.redistributeCourses')
  redistributeCourses(@Payload(new RpcValidationPipe()) payload: RedistributeGroupCoursesPayload, @Ctx() context: IUserContext) {
    return this.curriculum.redistribute(actorFromContext(context), payload.id, payload.resetManual ?? false);
  }

  @RequirePermissionsGuard({ action: Actions.DELETE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.delete')
  remove(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.groupService.remove(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.markReady')
  markReady(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.groupService.markReady(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.cancel')
  cancel(@Payload(new RpcValidationPipe()) payload: CancelGroupPayload, @Ctx() context: IUserContext) {
    return this.groupService.cancel(actorFromContext(context), payload.id, payload.reason);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.setContentSent')
  setContentSent(@Payload(new RpcValidationPipe()) payload: ContentSentPayload, @Ctx() context: IUserContext) {
    return this.groupService.setContentSent(actorFromContext(context), payload.id, payload.done);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.studentCandidates')
  studentCandidates(@Payload(new RpcValidationPipe()) payload: StudentCandidatesPayload, @Ctx() context: IUserContext) {
    return this.groupStudents.studentCandidates(actorFromContext(context), payload.id, payload.q);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.addStudent')
  addStudent(@Payload(new RpcValidationPipe()) payload: GroupStudentPayload, @Ctx() context: IUserContext) {
    return this.groupStudents.addStudent(actorFromContext(context), payload.id, payload.studentId);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.removeStudent')
  removeStudent(@Payload(new RpcValidationPipe()) payload: GroupStudentPayload, @Ctx() context: IUserContext) {
    return this.groupStudents.removeStudent(actorFromContext(context), payload.id, payload.studentId);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.setWhatsapp')
  setWhatsapp(@Payload(new RpcValidationPipe()) payload: WhatsappPayload, @Ctx() context: IUserContext) {
    return this.groupStudents.setWhatsapp(actorFromContext(context), payload.id, payload.studentId, payload.whatsappAdded);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.assignTeacher')
  assignTeacher(@Payload(new RpcValidationPipe()) payload: AssignTeacherPayload, @Ctx() context: IUserContext) {
    return this.groupTeacher.assign(actorFromContext(context), payload.id, payload.teacherId);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.unassignTeacher')
  unassignTeacher(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.groupTeacher.unassign(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.UPDATE, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.teacherCandidates')
  teacherCandidates(@Payload(new RpcValidationPipe()) payload: IdPayload, @Ctx() context: IUserContext) {
    return this.groupTeacher.candidates(actorFromContext(context), payload.id);
  }

  @RequirePermissionsGuard({ action: Actions.READ, subject: Subjects.GROUP })
  @MessagePattern('academics.groups.setFinalResult')
  setFinalResult(@Payload(new RpcValidationPipe()) payload: SetFinalResultPayload, @Ctx() context: IUserContext) {
    return this.groupStudents.setFinalResult(actorFromContext(context), payload.id, payload.studentId, payload.finalResult);
  }
}
