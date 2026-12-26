import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AcademicsErrors, GroupPaymentStatus, GroupStatus, READINESS_LOST_REASON } from '@darnozom/shared-types';
import { withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import { shouldRevertToForming } from '../domain/group-status';
import { computeReadiness } from '../domain/readiness';
import { Group } from './entities/group.entity';
import { Level } from '../level/entities/level.entity';
import { AgeRange } from 'src/age-range/entities/age-range.entity';
import { GroupAgeRange, GroupLean, GroupView } from './group.types';
import { GROUP_LABEL_FIELDS, GROUP_LABEL_POPULATE, groupLabel } from './group-label';
import { TaskClosingService } from '../task/task-closing.service';
import { FamilyPaymentStatusService } from 'src/billing/status/family-payment-status.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

@Injectable()
export class GroupStateService {
  constructor(
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    private readonly paymentStatus: FamilyPaymentStatusService,
    private readonly taskClosing: TaskClosingService,
    @InjectModel(Level.name) private readonly levelModel: Model<Level>,
    @InjectModel(AgeRange.name) private readonly ageRangeModel: Model<AgeRange>
  ) {}

  /** A group has no age ranges of its own: it inherits the ones set on its level. */
  async ageRangesForLevel(levelId: Types.ObjectId): Promise<GroupAgeRange[]> {
    const level = await this.levelModel.findOne({ _id: levelId }).select('ageRangeIds').lean<{ ageRangeIds?: Types.ObjectId[] } | null>().exec();
    if (!level?.ageRangeIds?.length) return [];
    const ranges = await this.ageRangeModel
      .find(withNotDeletedFilter({ _id: { $in: level.ageRangeIds } }))
      .select('nameEn nameAr minAge maxAge')
      .lean<GroupAgeRange[]>()
      .exec();
    const byId = new Map(ranges.map((r) => [String(r._id), r]));
    return level.ageRangeIds.flatMap((id) => byId.get(String(id)) ?? []);
  }

  /**
   * Replaces the group's stored `students[].paymentStatus` with the value derived from the ledger,
   * so `computeReadiness` stays a pure function reading a field while the field itself is now a
   * fact about money rather than something a person toggled (plan decision D4).
   */
  async withDerivedPaymentStatus(group: GroupLean): Promise<GroupLean> {
    if (group.students.length === 0) return group;
    const startDate = await this.effectiveStartDate(group);
    const studentIds = group.students.map((student) => String(student.studentId));
    const [statuses, pendingReview] = await Promise.all([
      this.paymentStatus.forGroup(group._id, studentIds, startDate),
      this.paymentStatus.hasPendingReview(group._id, studentIds),
    ]);
    return {
      ...group,
      students: group.students.map((student) => {
        const derived = (statuses.get(String(student.studentId)) ?? student.paymentStatus) as unknown as GroupPaymentStatus;
        const paymentStatus =
          derived === GroupPaymentStatus.UNPAID && pendingReview.has(String(student.studentId)) ? GroupPaymentStatus.UNDER_REVIEW : derived;
        return { ...student, paymentStatus };
      }),
    };
  }

  /** The group's start date (kept async so callers need not change if it is ever derived again). */
  async effectiveStartDate(group: Pick<GroupLean, 'startDate'>): Promise<Date | null> {
    return group.startDate ?? null;
  }

  /** True when `next` is a different calendar instant than the group's start date. */
  async startDateChanged(group: Pick<GroupLean, 'startDate'>, next: string | null): Promise<boolean> {
    const target = next ? new Date(next) : null;
    return (group.startDate?.getTime() ?? null) !== (target?.getTime() ?? null);
  }

  /** The group's label; looks the program and level names up only when the query did not populate them. */
  async labelOf(group: GroupLean): Promise<string> {
    if (group.program !== undefined || group.level !== undefined) return groupLabel(group);
    const found = await this.groupModel
      .findOne({ _id: group._id })
      .select(GROUP_LABEL_FIELDS)
      .populate(GROUP_LABEL_POPULATE)
      .lean<GroupLean | null>()
      .exec();
    return groupLabel(found ?? group);
  }

  async toView(group: GroupLean): Promise<GroupView> {
    const derived = await this.withDerivedPaymentStatus(group);
    return {
      ...derived,
      label: await this.labelOf(group),
      startDate: await this.effectiveStartDate(group),
      ageRanges: await this.ageRangesForLevel(group.levelId),
      readiness: computeReadiness(derived),
    };
  }

  async loadInOrg(actor: AcademicsActor, id: string): Promise<GroupLean> {
    const group = await this.groupModel
      .findOne(withNotDeletedFilter({ _id: oid(id), organizationId: oid(actor.organizationId) }))
      .lean<GroupLean>()
      .exec();
    if (!group) throw new NotFoundException(AcademicsErrors.GROUP_NOT_FOUND);
    return group;
  }

  async loadForWrite(actor: AcademicsActor, id: string): Promise<GroupLean> {
    const group = await this.loadInOrg(actor, id);
    if (group.status === GroupStatus.CANCELLED) throw new ConflictException(AcademicsErrors.GROUP_CANCELLED);
    if (group.status === GroupStatus.COMPLETED) throw new ConflictException(AcademicsErrors.GROUP_COMPLETED);
    return group;
  }

  /** Call after every write that can affect readiness. */
  async syncReadiness(groupId: string | Types.ObjectId): Promise<GroupView> {
    const group = await this.groupModel
      .findOne({ _id: oid(groupId) })
      .lean<GroupLean>()
      .exec();
    if (!group) throw new NotFoundException(AcademicsErrors.GROUP_NOT_FOUND);
    const derived = await this.withDerivedPaymentStatus(group);
    const readiness = computeReadiness(derived);
    const startDate = await this.effectiveStartDate(group);
    // The single point sub-project 1 calls after every readiness-affecting write, so no caller
    // needs to know pre-start tasks exist.
    await this.taskClosing.closeDoneItems(derived, new Date());
    if (!shouldRevertToForming(derived.status, readiness.ready)) return { ...derived, label: await this.labelOf(group), startDate, readiness };

    await this.groupModel
      .updateOne(
        { _id: derived._id, status: GroupStatus.READY_TO_START },
        {
          $set: { status: GroupStatus.FORMING },
          $push: {
            statusHistory: { from: GroupStatus.READY_TO_START, to: GroupStatus.FORMING, by: null, at: new Date(), reason: READINESS_LOST_REASON },
          },
        }
      )
      .exec();
    return { ...derived, label: await this.labelOf(group), startDate, status: GroupStatus.FORMING, readiness };
  }
}
