import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { AuthModule } from 'src/auth/auth.module';
import { RoleModule } from 'src/role/role.module';
import { Course, CourseSchema } from 'src/course/entities/course.entity';
import { TrainingCourse, TrainingCourseSchema } from 'src/academics/training-course/entities/training-course.entity';
import { User, UserSchema } from 'src/user/entities/user.entity';
import { UserModule } from 'src/user/user.module';
import { Program, ProgramSchema } from './program/entities/program.entity';
import { ProgramService } from './program/program.service';
import { ProgramControllerMessage } from './program/program.controller.message';
import { AgeRange, AgeRangeSchema } from 'src/age-range/entities/age-range.entity';
import { Level, LevelSchema } from './level/entities/level.entity';
import { LevelService } from './level/level.service';
import { LevelControllerMessage } from './level/level.controller.message';
import { AcademicSubject, AcademicSubjectSchema } from './subject/entities/subject.entity';
import { SubjectService } from './subject/subject.service';
import { SubjectControllerMessage } from './subject/subject.controller.message';
import { TrainingCourseService } from './training-course/training-course.service';
import { TrainingCourseControllerMessage } from './training-course/training-course.controller.message';
import { GroupCurriculumService } from './group/group-curriculum.service';
import { SessionCourseService } from './session/session-course.service';
import { Group, GroupSchema } from './group/entities/group.entity';
import { GroupStateService } from './group/group-state.service';
import { GroupService } from './group/group.service';
import { GroupTeacherService } from './group/group-teacher.service';
import { GroupAttendanceService } from './group/group-attendance.service';
import { GroupStudentsService } from './group/group-students.service';
import { GroupControllerMessage } from './group/group.controller.message';
import { QuickGroupControllerMessage } from './group/quick-group.controller.message';
import { QuickGroupService } from './group/quick-group.service';
import { GroupImportControllerMessage } from './group/group-import.controller.message';
import { GroupImportService } from './group/group-import.service';
import { GROUP_IMPORT_QUEUE, GroupImportJobs, GroupImportProcessor } from './group/group-import.queue';
import { TeacherAvailability, TeacherAvailabilitySchema } from './teacher-availability/entities/teacher-availability.entity';
import { TeacherAvailabilityService } from './teacher-availability/teacher-availability.service';
import { TeacherAvailabilityControllerMessage } from './teacher-availability/teacher-availability.controller.message';
import { FollowUp, FollowUpSchema } from './follow-up/entities/follow-up.entity';
import { Task, TaskSchema } from './task/entities/task.entity';
import { MyWorkHiddenItem, MyWorkHiddenItemSchema } from './task/entities/my-work-hidden-item.entity';
import { TaskClosingService } from './task/task-closing.service';
import { TaskEscalationService } from './task/task-escalation.service';
import { TaskGenerationService } from './task/task-generation.service';
import { TaskNotificationService } from './task/task-notification.service';
import { TaskControllerMessage } from './task/task.controller.message';
import { TaskService } from './task/task.service';
import { MyWorkService } from './task/my-work.service';
import { TaskUserService } from './task/task-user.service';
import { FollowUpService } from './follow-up/follow-up.service';
import { Session, SessionSchema } from './session/entities/session.entity';
import { SessionPresence, SessionPresenceSchema } from './session/entities/session-presence.entity';
import { SessionScheduleService } from './session/session-schedule.service';
import { GroupStartService } from './session/group-start.service';
import { AttendanceReportService } from './session/attendance-report.service';
import { SessionAttendanceService } from './session/session-attendance.service';
import { SupervisorVisitsService } from './session/supervisor-visits.service';
import { SessionPresenceService } from './session/session-presence.service';
import { SessionCompletionService } from './session/session-completion.service';
import { SessionQueryService } from './session/session-query.service';
import { SessionReportService } from './session/session-report.service';
import { SessionStateService } from './session/session-state.service';
import { SessionStatusProcessor } from './session/session-status.processor';
import { SessionStatusScheduler } from './session/session-status.scheduler';
import { SessionControllerMessage } from './session/session.controller.message';
import { SESSION_STATUS_QUEUE } from './session/session.queue';
import { SESSION_REMINDER_QUEUE } from './session/reminder/session-reminder.queue';
import { SessionReminderService } from './session/reminder/session-reminder.service';
import { SessionReminderScheduler } from './session/reminder/session-reminder.scheduler';
import { SessionReminderProcessor } from './session/reminder/session-reminder.processor';
import { Organization, OrganizationSchema } from 'src/organization/entities/organization.entity';
import { PreStartTaskProcessor } from './task/task.processor';
import { PreStartTaskScheduler } from './task/task.scheduler';
import { PRE_START_TASK_QUEUE } from './task/task.queue';
import { NotificationModule } from 'src/notification/notification.module';
import { AgoraModule } from 'src/agora/agora.module';
import { SupervisionEvaluation, SupervisionEvaluationSchema } from './supervision/entities/supervision-evaluation.entity';
import { SupervisionService } from './supervision/supervision.service';
import { TeacherControllerMessage } from './teacher/teacher.controller.message';
import { TeacherOverviewService } from './teacher/teacher-overview.service';
import { SupervisionControllerMessage } from './supervision/supervision.controller.message';
import { BillingModule } from 'src/billing/billing.module';
import { BillingLedgerListener } from './events/billing-ledger.listener';
import { BillingSubscriptionListener } from './events/billing-subscription.listener';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Program.name, schema: ProgramSchema },
      { name: Course.name, schema: CourseSchema },
      { name: TrainingCourse.name, schema: TrainingCourseSchema },
      { name: Level.name, schema: LevelSchema },
      { name: AgeRange.name, schema: AgeRangeSchema },
      { name: AcademicSubject.name, schema: AcademicSubjectSchema },
      { name: Group.name, schema: GroupSchema },
      { name: TeacherAvailability.name, schema: TeacherAvailabilitySchema },
      { name: User.name, schema: UserSchema },
      { name: Session.name, schema: SessionSchema },
      { name: SessionPresence.name, schema: SessionPresenceSchema },
      { name: FollowUp.name, schema: FollowUpSchema },
      { name: Task.name, schema: TaskSchema },
      { name: MyWorkHiddenItem.name, schema: MyWorkHiddenItemSchema },
      { name: SupervisionEvaluation.name, schema: SupervisionEvaluationSchema },
      { name: Organization.name, schema: OrganizationSchema },
    ]),
    BullModule.registerQueue({ name: SESSION_STATUS_QUEUE }),
    BullModule.registerQueue({ name: SESSION_REMINDER_QUEUE }),
    BullModule.registerQueue({ name: PRE_START_TASK_QUEUE }),
    BullModule.registerQueue({ name: GROUP_IMPORT_QUEUE }),
    NotificationModule,
    AgoraModule,
    forwardRef(() => AuthModule),
    forwardRef(() => UserModule),
    RoleModule,
    BillingModule,
  ],
  controllers: [
    ProgramControllerMessage,
    LevelControllerMessage,
    SubjectControllerMessage,
    TrainingCourseControllerMessage,
    TeacherAvailabilityControllerMessage,
    GroupControllerMessage,
    QuickGroupControllerMessage,
    GroupImportControllerMessage,
    SessionControllerMessage,
    TaskControllerMessage,
    SupervisionControllerMessage,
    TeacherControllerMessage,
  ],
  providers: [
    ProgramService,
    LevelService,
    SubjectService,
    TrainingCourseService,
    GroupCurriculumService,
    SessionCourseService,
    TeacherAvailabilityService,
    GroupStateService,
    GroupService,
    QuickGroupService,
    GroupImportService,
    GroupImportJobs,
    GroupImportProcessor,
    GroupTeacherService,
    GroupStudentsService,
    GroupAttendanceService,
    SessionStateService,
    GroupStartService,
    SessionScheduleService,
    SessionQueryService,
    SessionAttendanceService,
    AttendanceReportService,
    SupervisorVisitsService,
    SessionPresenceService,
    SessionCompletionService,
    SessionReportService,
    FollowUpService,
    SessionStatusProcessor,
    SessionStatusScheduler,
    SessionReminderService,
    SessionReminderScheduler,
    SessionReminderProcessor,
    TaskClosingService,
    TaskEscalationService,
    TaskGenerationService,
    TaskNotificationService,
    TaskUserService,
    PreStartTaskProcessor,
    PreStartTaskScheduler,
    TaskService,
    MyWorkService,
    SupervisionService,
    TeacherOverviewService,
    BillingLedgerListener,
    BillingSubscriptionListener,
  ],
})
export class AcademicsModule {}
