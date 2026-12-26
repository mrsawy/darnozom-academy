import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { ClientSession, Model, Types } from 'mongoose';
import { AcademicsErrors, GROUP_EDITOR_ROLES, GroupStatus, hasAnyRole, TOTAL_SESSIONS_MAX } from '@darnozom/shared-types';
import { AcademicsActor } from '../common/actor';
import { buildCurriculum } from '../domain/course-distribution';
import { SessionScheduleService } from '../session/session-schedule.service';
import { TrainingCourseService } from '../training-course/training-course.service';
import { Group } from './entities/group.entity';
import { GroupStateService } from './group-state.service';
import { GroupCourseLean, GroupLean, GroupView } from './group.types';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

export interface CurriculumInput {
  courseId: string;
  sessionCount?: number;
}

/** A group's ordered courses and how many sessions each takes. */
@Injectable()
export class GroupCurriculumService {
  constructor(
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    private readonly courses: TrainingCourseService,
    private readonly state: GroupStateService,
    private readonly schedule: SessionScheduleService
  ) {}

  /** The group's own teacher or a group editor may change its curriculum. */
  private async loadEditable(actor: AcademicsActor, groupId: string): Promise<GroupLean> {
    const group = await this.state.loadForWrite(actor, groupId);
    const isTeacher = group.teacherId !== null && String(group.teacherId) === actor._id;
    if (!isTeacher && !hasAnyRole(actor, GROUP_EDITOR_ROLES)) throw new ForbiddenException(AcademicsErrors.TEACHER_ACCESS_DENIED);
    return group;
  }

  /** Names of the group's courses (id → name), so a teacher without catalog access still sees them. */
  async courseNames(actor: AcademicsActor, group: Pick<GroupLean, 'programId' | 'levelId' | 'courses'>): Promise<Record<string, string>> {
    if (!group.courses?.length) return {};
    const wanted = new Set(group.courses.map((c) => String(c.courseId)));
    const catalog = await this.courses.findAll(actor, { programId: String(group.programId), levelId: String(group.levelId) });
    return Object.fromEntries(catalog.filter((c) => wanted.has(String(c._id))).map((c) => [String(c._id), c.name]));
  }

  private assertUnique(ids: string[]) {
    if (new Set(ids).size !== ids.length) throw new BadRequestException(AcademicsErrors.GROUP_COURSES_INVALID);
  }

  /**
   * The curriculum a new group starts with.
   * - No `input`: every course of the program and level, in their order.
   * - Every entry has a sessionCount: used as given; the total is their sum.
   * - Otherwise the total (given, or the sum of suggested counts) is split in proportion to the suggested counts.
   */
  async initial(
    actor: AcademicsActor,
    programId: Types.ObjectId,
    levelId: Types.ObjectId,
    input?: CurriculumInput[],
    totalSessions?: number | null,
    session?: ClientSession
  ): Promise<{ courses: GroupCourseLean[]; totalSessions: number | null }> {
    if (input) this.assertUnique(input.map((entry) => entry.courseId));
    const picked = input
      ? await this.courses.findMany(
          actor,
          input.map((entry) => entry.courseId),
          session
        )
      : await this.courses.forProgramLevel(actor, programId, levelId, session);
    if (picked.length === 0) return { courses: [], totalSessions: totalSessions ?? null };

    if (input?.every((entry) => entry.sessionCount !== undefined)) {
      const courses = input.map((entry, index) => ({ courseId: oid(entry.courseId), order: index + 1, sessionCount: entry.sessionCount! }));
      return { courses, totalSessions: this.totalOf(courses) };
    }
    const built = buildCurriculum(
      picked.map((course) => ({ courseId: course._id, suggestedSessions: course.suggestedSessions })),
      totalSessions
    );
    if (built.totalSessions > TOTAL_SESSIONS_MAX) throw new BadRequestException(AcademicsErrors.INVALID_GROUP_SESSION_RANGE);
    return { courses: built.courses, totalSessions: built.totalSessions > 0 ? built.totalSessions : null };
  }

  private totalOf(courses: { sessionCount: number }[]): number | null {
    const total = courses.reduce((sum, entry) => sum + entry.sessionCount, 0);
    if (total > TOTAL_SESSIONS_MAX) throw new BadRequestException(AcademicsErrors.INVALID_GROUP_SESSION_RANGE);
    return total > 0 ? total : null;
  }

  /**
   * Replaces the curriculum (order and per-course counts). The courses' own suggested counts never change.
   * On a running group, upcoming sessions are added or removed to match the new total, and every
   * open session gets its course again.
   */
  async setCourses(actor: AcademicsActor, groupId: string, input: { courseId: string; sessionCount: number }[]): Promise<GroupView> {
    const group = await this.loadEditable(actor, groupId);
    this.assertUnique(input.map((entry) => entry.courseId));
    await this.courses.findMany(
      actor,
      input.map((entry) => entry.courseId)
    );
    const courses = input.map((entry, index) => ({ courseId: oid(entry.courseId), order: index + 1, sessionCount: entry.sessionCount }));
    const totalSessions = this.totalOf(courses);
    const running = group.status === GroupStatus.RUNNING;
    if (running) {
      // A course that has already been taught stays, and keeps at least the sessions already held.
      const held = await this.schedule.heldCountsByCourse(group._id);
      for (const [courseId, count] of held) {
        const entry = courses.find((c) => String(c.courseId) === courseId);
        if (!entry || entry.sessionCount < count) throw new ConflictException(AcademicsErrors.GROUP_COURSE_ALREADY_TAUGHT);
      }
    }
    const totalChanged = totalSessions !== (group.totalSessions ?? null);
    if (totalChanged && group.plannedSessions?.length && !running) throw new ConflictException(AcademicsErrors.IMPORTED_SESSION_PLAN_LOCKED);
    if (running && totalSessions === null) throw new BadRequestException(AcademicsErrors.GROUP_TOTAL_SESSIONS_REQUIRED);

    await this.groupModel.updateOne({ _id: group._id }, { $set: { courses, totalSessions } }).exec();
    // A new count re-plans the upcoming sessions (which also redistributes); a new order only redistributes.
    if (running && totalChanged) {
      await this.schedule.regenerateUpcoming(
        { _id: group._id, organizationId: group.organizationId, teacherId: group.teacherId, totalSessions, courses },
        { schedule: group.schedule, timezone: group.timezone }
      );
    } else if (running) {
      await this.schedule.redistributeCourses(group._id, courses);
    }
    return this.state.syncReadiness(group._id);
  }

  /** Splits a new total across the group's current courses in proportion to their current counts. */
  rescale(courses: GroupCourseLean[], totalSessions: number): GroupCourseLean[] {
    const built = buildCurriculum(
      courses.toSorted((a, b) => a.order - b.order).map((entry) => ({ courseId: entry.courseId, suggestedSessions: entry.sessionCount })),
      totalSessions
    );
    return built.courses;
  }

  /**
   * A group that has not started shares its sessions across every course of its program and level
   * (in the courses' order). Courses split the total evenly, or in proportion to their suggested counts
   * when they have one; with fewer sessions than courses, the later courses get none. Falls back to
   * rescaling the group's own courses when the catalog has none for this program and level.
   */
  async spreadAcrossCatalog(
    actor: AcademicsActor,
    group: Pick<GroupLean, 'courses'>,
    programId: Types.ObjectId,
    levelId: Types.ObjectId,
    totalSessions: number
  ): Promise<GroupCourseLean[]> {
    const catalog = await this.courses.forProgramLevel(actor, programId, levelId);
    if (catalog.length === 0) return this.rescale(group.courses ?? [], totalSessions);
    const built = buildCurriculum(
      catalog.map((course) => ({ courseId: course._id, suggestedSessions: course.suggestedSessions })),
      totalSessions
    );
    return built.courses.filter((entry) => entry.sessionCount > 0).map((entry, index) => ({ ...entry, order: index + 1 }));
  }

  /** Gives every open session of a running group its course again. */
  async redistribute(actor: AcademicsActor, groupId: string, resetManual = false): Promise<GroupView> {
    const group = await this.loadEditable(actor, groupId);
    if (group.status === GroupStatus.RUNNING) {
      await this.schedule.redistributeCourses(
        group._id,
        (group.courses ?? []).toSorted((a, b) => a.order - b.order),
        { resetManual }
      );
    }
    return this.state.syncReadiness(group._id);
  }

  /**
   * Hand-edited plan of a group that has not started: the given sessions replace the weekly pattern
   * (and the total follows their count). An empty list goes back to the weekly schedule.
   */
  async setPlannedSessions(
    actor: AcademicsActor,
    groupId: string,
    sessions: { date: string; startTime: string; durationMinutes: number; courseId?: string | null }[]
  ): Promise<GroupView> {
    const group = await this.loadEditable(actor, groupId);
    if (group.status === GroupStatus.RUNNING) throw new ConflictException(AcademicsErrors.GROUP_NOT_READY);
    if (sessions.length === 0) {
      const fromCourses = this.totalOf(group.courses ?? []);
      await this.groupModel
        .updateOne({ _id: group._id }, { $unset: { plannedSessions: 1 }, ...(fromCourses ? { $set: { totalSessions: fromCourses } } : {}) })
        .exec();
      return this.state.syncReadiness(group._id);
    }
    const planned = sessions
      .map(({ date, startTime, durationMinutes, courseId }) => {
        const [hour, minute] = startTime.split(':').map(Number);
        const start = DateTime.fromISO(date, { zone: group.timezone }).set({ hour, minute });
        if (!start.isValid) throw new BadRequestException(AcademicsErrors.INVALID_GROUP_SESSION_RANGE);
        return {
          startsAt: start.toUTC().toJSDate(),
          endsAt: start.plus({ minutes: durationMinutes }).toUTC().toJSDate(),
          ...(courseId ? { courseId: oid(courseId) } : { courseId: null }),
        };
      })
      .toSorted((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    await this.groupModel.updateOne({ _id: group._id }, { $set: { plannedSessions: planned, totalSessions: planned.length } }).exec();
    return this.state.syncReadiness(group._id);
  }
}
