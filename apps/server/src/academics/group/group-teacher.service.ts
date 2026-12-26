import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AcademicsErrors, AvailabilitySlot, GroupStatus, hasRole, Roles, ScheduleSlot, TeacherFitReason } from '@darnozom/shared-types';
import { User } from 'src/user/entities/user.entity';
import { AcademicsActor } from '../common/actor';
import { checkTeacherFit, TeacherFitResult } from '../domain/teacher-fit';
import { TeacherAvailability } from '../teacher-availability/entities/teacher-availability.entity';
import { Group } from './entities/group.entity';
import { GroupStateService } from './group-state.service';
import { GroupLean, GroupView } from './group.types';
import { GROUP_LABEL_FIELDS, GROUP_LABEL_POPULATE, groupLabel, type GroupLabelSource } from 'src/academics/group/group-label';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const TEACHER_FIELDS = '_id firstName lastName roleName additionalRoles';

interface TeacherLean {
  _id: Types.ObjectId;
  firstName?: string;
  lastName?: string;
  roleName: Roles;
  additionalRoles?: Roles[];
}

/**
 * Availability and overlaps are advisory: staff may assign any instructor whatever their declared
 * times. Only a person who isn't an instructor can't teach a group.
 */
const isBlocked = (fit: TeacherFitResult) => fit.reasons.includes(TeacherFitReason.NOT_INSTRUCTOR);

type FitGroup = Pick<GroupLean, 'schedule' | 'timezone'> & { _id?: Types.ObjectId; startDate?: Date | null };

@Injectable()
export class GroupTeacherService {
  constructor(
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(TeacherAvailability.name) private readonly availabilityModel: Model<TeacherAvailability>,
    private readonly state: GroupStateService
  ) {}

  async evaluateFit(group: FitGroup, teacher: TeacherLean, referenceDate?: Date): Promise<TeacherFitResult> {
    const [availability, others, reference] = await Promise.all([
      this.availabilityModel.findOne({ teacherId: teacher._id }).lean<{ timezone: string; slots: AvailabilitySlot[] }>().exec(),
      this.groupModel
        .find({ teacherId: teacher._id, status: { $ne: GroupStatus.CANCELLED }, deletedAt: null, ...(group._id ? { _id: { $ne: group._id } } : {}) })
        .select(`_id ${GROUP_LABEL_FIELDS} timezone`)
        .populate(GROUP_LABEL_POPULATE)
        .lean<(GroupLabelSource & { _id: Types.ObjectId; schedule: ScheduleSlot[]; timezone: string })[]>()
        .exec(),
      Promise.resolve(referenceDate ?? group.startDate ?? new Date()),
    ]);
    return checkTeacherFit({
      isInstructor: hasRole(teacher, Roles.INSTRUCTOR),
      groupSchedule: group.schedule,
      groupTimezone: group.timezone,
      referenceDate: reference,
      availability: availability ? { timezone: availability.timezone, slots: availability.slots } : null,
      otherGroups: others.map((o) => ({ _id: String(o._id), name: groupLabel(o), timezone: o.timezone, schedule: o.schedule })),
    });
  }

  private async loadTeacher(actor: AcademicsActor, teacherId: string): Promise<TeacherLean> {
    const teacher = await this.userModel
      .findOne({ _id: oid(teacherId), organizationId: oid(actor.organizationId), deletedAt: null })
      .select(TEACHER_FIELDS)
      .lean<TeacherLean>()
      .exec();
    if (!teacher) throw new NotFoundException(AcademicsErrors.TEACHER_NOT_FOUND_IN_ORGANIZATION);
    return teacher;
  }

  async assign(actor: AcademicsActor, id: string, teacherId: string): Promise<GroupView> {
    const group = await this.state.loadForWrite(actor, id);
    if (group.status === GroupStatus.RUNNING) throw new ConflictException(AcademicsErrors.GROUP_RUNNING_TEACHER_LOCKED);
    const teacher = await this.loadTeacher(actor, teacherId);
    const fit = await this.evaluateFit(group, teacher);
    if (isBlocked(fit)) throw new ConflictException(AcademicsErrors.TEACHER_NOT_ASSIGNABLE);
    await this.groupModel.updateOne({ _id: group._id }, { $set: { teacherId: teacher._id } }).exec();
    return this.state.syncReadiness(group._id);
  }

  async unassign(actor: AcademicsActor, id: string): Promise<GroupView> {
    const group = await this.state.loadForWrite(actor, id);
    if (group.status === GroupStatus.RUNNING) throw new ConflictException(AcademicsErrors.GROUP_RUNNING_TEACHER_LOCKED);
    await this.groupModel.updateOne({ _id: group._id }, { $set: { teacherId: null } }).exec();
    return this.state.syncReadiness(group._id);
  }

  async candidates(actor: AcademicsActor, id: string): Promise<{ teacherId: string; name: string; ok: boolean; reasons: TeacherFitReason[] }[]> {
    const group = await this.state.loadInOrg(actor, id);
    const [teachers, reference] = await Promise.all([
      this.userModel
        .find({
          organizationId: oid(actor.organizationId),
          deletedAt: null,
          $or: [{ roleName: Roles.INSTRUCTOR }, { additionalRoles: Roles.INSTRUCTOR }],
        })
        .select(TEACHER_FIELDS)
        .lean<TeacherLean[]>()
        .exec(),
      Promise.resolve(group.startDate ?? new Date()),
    ]);
    return Promise.all(
      teachers.map(async (teacher) => {
        const fit = await this.evaluateFit(group, teacher, reference);
        return {
          teacherId: String(teacher._id),
          name: `${teacher.firstName ?? ''} ${teacher.lastName ?? ''}`.trim(),
          ok: fit.ok,
          reasons: fit.reasons,
        };
      })
    );
  }

  async assertScheduleChangeFits(
    actor: AcademicsActor,
    group: GroupLean,
    next: { schedule: ScheduleSlot[]; timezone: string; startDate?: Date | null }
  ): Promise<void> {
    if (!group.teacherId) return;
    const teacher = await this.userModel.findOne({ _id: group.teacherId }).select(TEACHER_FIELDS).lean<TeacherLean>().exec();
    if (!teacher) return;
    // undefined = unchanged.
    const startDate = next.startDate === undefined ? group.startDate : next.startDate;
    const fit = await this.evaluateFit({ ...group, schedule: next.schedule, timezone: next.timezone, startDate }, teacher);
    if (isBlocked(fit)) throw new ConflictException(AcademicsErrors.TEACHER_NOT_ASSIGNABLE);
  }
}
