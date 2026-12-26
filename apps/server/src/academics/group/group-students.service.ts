import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { AcademicsErrors, CertificateErrors, FinalResult, GroupPaymentStatus, GroupStatus, GroupStudentStatus, Roles } from '@darnozom/shared-types';
import { User } from 'src/user/entities/user.entity';
import { SubscriptionService } from 'src/billing/subscription/subscription.service';
import { AcademicsActor } from '../common/actor';
import { fuzzyUserIds } from '../../user/utils/fuzzy-user-search';
import { Group } from './entities/group.entity';
import { GroupStateService } from './group-state.service';
import { GroupLean, GroupView } from './group.types';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const CANDIDATE_LIMIT = 20;

@Injectable()
export class GroupStudentsService {
  constructor(
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly state: GroupStateService,
    private readonly subscriptions: SubscriptionService
  ) {}

  private hasStudent(group: GroupLean, studentId: string) {
    return group.students.some((s) => String(s.studentId) === studentId);
  }

  async studentCandidates(actor: AcademicsActor, id: string, q?: string) {
    const group = await this.state.loadInOrg(actor, id);
    const filter: FilterQuery<User> = {
      organizationId: oid(actor.organizationId),
      roleName: Roles.STUDENT,
      deletedAt: null,
      _id: { $nin: group.students.map((s) => s.studentId) },
    };
    const text = q?.trim();
    if (text) {
      // Typos allowed: rank the organization's students by how well they match, best first.
      const ids = await fuzzyUserIds(this.userModel, filter, text, CANDIDATE_LIMIT);
      const found = await this.userModel.find({ _id: { $in: ids } }).select('_id firstName lastName username email phone').lean().exec();
      const byId = new Map(found.map((user) => [String(user._id), user]));
      return ids.flatMap((id) => byId.get(String(id)) ?? []);
    }
    return this.userModel.find(filter).select('_id firstName lastName username email phone').limit(CANDIDATE_LIMIT).lean().exec();
  }

  async addStudent(actor: AcademicsActor, id: string, studentId: string): Promise<GroupView> {
    const group = await this.state.loadForWrite(actor, id);
    const student = await this.userModel
      .findOne({ _id: oid(studentId), organizationId: oid(actor.organizationId), roleName: Roles.STUDENT, deletedAt: null })
      .select('_id')
      .lean()
      .exec();
    if (!student) throw new BadRequestException(AcademicsErrors.STUDENT_NOT_FOUND_IN_ORGANIZATION);
    if (this.hasStudent(group, studentId)) throw new ConflictException(AcademicsErrors.STUDENT_ALREADY_IN_GROUP);

    // One conditional update so concurrent adds can never duplicate a student.
    const result = await this.groupModel
      .updateOne(
        {
          _id: group._id,
          status: { $ne: GroupStatus.CANCELLED },
          deletedAt: null,
          'students.studentId': { $ne: oid(studentId) },
        },
        {
          $push: {
            students: {
              studentId: oid(studentId),
              paymentStatus: GroupPaymentStatus.UNPAID,
              whatsappAdded: true,
              status: GroupStudentStatus.ACTIVE,
              addedAt: new Date(),
              addedBy: oid(actor._id),
            },
          },
        }
      )
      .exec();

    if (result.modifiedCount === 0) {
      const current = await this.groupModel.findOne({ _id: group._id }).lean<GroupLean>().exec();
      if (!current) throw new NotFoundException(AcademicsErrors.GROUP_NOT_FOUND);
      if (current.status === GroupStatus.CANCELLED) throw new ConflictException(AcademicsErrors.GROUP_CANCELLED);
      if (this.hasStudent(current, studentId)) throw new ConflictException(AcademicsErrors.STUDENT_ALREADY_IN_GROUP);
      // The conditional update only fails for a cancelled group or a duplicate added concurrently.
      throw new ConflictException(AcademicsErrors.STUDENT_ALREADY_IN_GROUP);
    }
    return this.state.syncReadiness(group._id);
  }

  async removeStudent(actor: AcademicsActor, id: string, studentId: string): Promise<GroupView> {
    const group = await this.state.loadForWrite(actor, id);
    const entry = group.students.find((s) => String(s.studentId) === studentId);
    if (!entry || entry.status === GroupStudentStatus.WITHDRAWN) throw new NotFoundException(AcademicsErrors.STUDENT_NOT_IN_GROUP);
    await this.detach(group, studentId);
    // Leaving the group ends what the family owes for it: unpaid charges are cancelled, paid ones stay.
    await this.subscriptions.removeForStudent(actor, String(group._id), studentId);
    return this.state.syncReadiness(group._id);
  }

  /**
   * Called when a subscription is removed: the student is no longer paying for the group, so they
   * leave it too. A no-op when they are already gone.
   */
  async removeIfPresent(organizationId: string, groupId: string, studentId: string): Promise<void> {
    const group = await this.groupModel
      .findOne({ _id: oid(groupId), organizationId: oid(organizationId), deletedAt: null })
      .lean<GroupLean>()
      .exec();
    if (!group || group.status === GroupStatus.CANCELLED || group.status === GroupStatus.COMPLETED) return;
    const entry = group.students.find((s) => String(s.studentId) === studentId);
    if (!entry || entry.status === GroupStudentStatus.WITHDRAWN) return;
    await this.detach(group, studentId);
    await this.state.syncReadiness(group._id);
  }

  private async detach(group: GroupLean, studentId: string): Promise<void> {
    // A running group keeps the entry (as WITHDRAWN) so attendance history still points at a student.
    await (group.status === GroupStatus.RUNNING
      ? this.markWithdrawn(group._id, studentId)
      : this.groupModel.updateOne({ _id: group._id }, { $pull: { students: { studentId: oid(studentId) } } }).exec());
  }

  /** Sets the student's entry to WITHDRAWN (kept for history). Used when removing from a running group and by follow-up decisions. */
  async markWithdrawn(groupId: Types.ObjectId, studentId: string): Promise<void> {
    await this.groupModel
      .updateOne(
        { _id: groupId, 'students.studentId': oid(studentId) },
        { $set: { 'students.$.status': GroupStudentStatus.WITHDRAWN, 'students.$.withdrawnAt': new Date() } }
      )
      .exec();
  }

  async setWhatsapp(actor: AcademicsActor, id: string, studentId: string, whatsappAdded: boolean): Promise<GroupView> {
    const group = await this.state.loadForWrite(actor, id);
    const result = await this.groupModel
      .updateOne({ _id: group._id, 'students.studentId': oid(studentId) }, { $set: { 'students.$.whatsappAdded': whatsappAdded } })
      .exec();
    if (result.matchedCount === 0) throw new NotFoundException(AcademicsErrors.STUDENT_NOT_IN_GROUP);
    return this.state.syncReadiness(group._id);
  }

  async setFinalResult(actor: AcademicsActor, id: string, studentId: string, finalResult: FinalResult): Promise<GroupView> {
    const group = await this.state.loadInOrg(actor, id);
    if (group.status !== GroupStatus.RUNNING && group.status !== GroupStatus.COMPLETED) {
      throw new BadRequestException(CertificateErrors.GROUP_NOT_COMPLETED);
    }
    const isTeacher = group.teacherId && String(group.teacherId) === String(actor._id);
    const allRoles = [actor.roleName, ...(actor.additionalRoles || [])];
    const isPrivileged = allRoles.some((r) => [Roles.MANAGER, Roles.SUPER_ADMIN].includes(r));
    if (!isTeacher && !isPrivileged) {
      throw new ForbiddenException(CertificateErrors.NOT_GROUP_TEACHER);
    }
    if (!Object.values(FinalResult).includes(finalResult)) {
      throw new BadRequestException(CertificateErrors.INVALID_FINAL_RESULT);
    }
    const student = group.students.find((s) => String(s.studentId) === studentId && s.status === GroupStudentStatus.ACTIVE);
    if (!student) {
      throw new NotFoundException(AcademicsErrors.STUDENT_NOT_IN_GROUP);
    }
    const result = await this.groupModel
      .updateOne(
        { _id: group._id, 'students.studentId': oid(studentId) },
        {
          $set: {
            'students.$.finalResult': finalResult,
            'students.$.finalResultBy': oid(actor._id),
            'students.$.finalResultAt': new Date(),
          },
        }
      )
      .exec();
    if (result.matchedCount === 0) throw new NotFoundException(AcademicsErrors.STUDENT_NOT_IN_GROUP);
    const updated = await this.state.loadInOrg(actor, id);
    return this.state.toView(updated);
  }
}
