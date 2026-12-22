import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AcademicsErrors, GROUP_EDITOR_ROLES, hasAnyRole, SessionStatus } from '@darnozom/shared-types';
import { AcademicsActor } from '../common/actor';
import { Group } from '../group/entities/group.entity';
import { GroupCourseLean } from '../group/group.types';
import { Session } from './entities/session.entity';
import { SessionScheduleService } from './session-schedule.service';
import { SessionStateService } from './session-state.service';
import { SessionView } from './session.types';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

/** Lets the session's teacher or a group editor choose which curriculum course a session teaches. */
@Injectable()
export class SessionCourseService {
  constructor(
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    private readonly state: SessionStateService,
    private readonly schedule: SessionScheduleService
  ) {}

  /**
   * Sets the session's course by hand; later redistributions leave it alone.
   * courseId null hands it back to the automatic blocks and redistributes the group.
   */
  async setCourse(actor: AcademicsActor, id: string, courseId: string | null): Promise<SessionView> {
    const session = await this.state.loadInOrg(actor, id);
    const isTeacher = String(session.teacherId) === actor._id;
    if (!isTeacher && !hasAnyRole(actor, GROUP_EDITOR_ROLES)) throw new ForbiddenException(AcademicsErrors.NOT_SESSION_TEACHER);

    // Once a session has been held (or cancelled) the course it taught is history.
    if (session.status !== SessionStatus.SCHEDULED) throw new ConflictException(AcademicsErrors.SESSION_COURSE_LOCKED);

    const group = await this.groupModel
      .findOne({ _id: session.groupId, organizationId: oid(actor.organizationId), deletedAt: null })
      .select('courses')
      .lean<{ courses?: GroupCourseLean[] } | null>()
      .exec();
    if (!group) throw new NotFoundException(AcademicsErrors.GROUP_NOT_FOUND);
    const curriculum = (group.courses ?? []).toSorted((a, b) => a.order - b.order);

    if (courseId === null) {
      await this.sessionModel.updateOne({ _id: session._id }, { $set: { courseManuallySet: false } }).exec();
      await this.schedule.redistributeCourses(session.groupId, curriculum);
      return this.state.reload(session._id);
    }
    if (!curriculum.some((entry) => String(entry.courseId) === courseId)) {
      throw new BadRequestException(AcademicsErrors.SESSION_COURSE_NOT_IN_GROUP);
    }
    await this.sessionModel.updateOne({ _id: session._id }, { $set: { courseId: oid(courseId), courseManuallySet: true } }).exec();
    return this.state.reload(session._id);
  }
}
