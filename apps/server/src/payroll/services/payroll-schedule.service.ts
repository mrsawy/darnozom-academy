import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Currency, GroupPayModel, GroupStatus } from '@darnozom/shared-types';
import { Group } from '../../academics/group/entities/group.entity';
import { User } from '../../user/entities/user.entity';
import { GroupPayRule } from '../entities/group-pay-rule.entity';
import { monthlyPayments } from '../domain/payroll-calculator';
import { GROUP_LABEL_FIELDS, GROUP_LABEL_POPULATE, groupLabel, type GroupLabelSource } from 'src/academics/group/group-label';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const day = (date: Date) => date.toISOString().slice(0, 10);

export interface PayrollDueItem {
  teacherId: string;
  teacherName: string;
  groupId: string;
  groupName: string;
  amount: number;
  currency: Currency;
  /** The month of work being paid, YYYY-MM-DD, both days included. */
  periodStart: string;
  periodEnd: string;
  /** The day it is paid, YYYY-MM-DD. */
  payDate: string;
}

/** The payments that fall due inside a date range, so staff can see what is owed and when without generating statements. */
@Injectable()
export class PayrollScheduleService {
  constructor(
    @InjectModel(GroupPayRule.name) private readonly ruleModel: Model<GroupPayRule>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(User.name) private readonly userModel: Model<User>
  ) {}

  /**
   * A fixed-amount rule earns its full amount for each month from its start day and pays it a month later
   * (a rule starting 6 Dec pays on 6 Jan, 6 Feb, ...), for as long as the rule stands and the group runs.
   * Other models depend on what is collected, so they have no pay date here.
   */
  async dueInRange(organizationId: string, from: string, to: string): Promise<PayrollDueItem[]> {
    const rangeEnd = new Date(`${to.slice(0, 10)}T00:00:00.000Z`);
    rangeEnd.setUTCDate(rangeEnd.getUTCDate() + 1);

    const rows = await this.ruleModel
      .find({ organizationId: oid(organizationId), effectiveFrom: { $lt: rangeEnd } })
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query#sort, not Array#sort
      .sort({ effectiveFrom: 1, createdAt: 1 })
      .lean<(GroupPayRule & { _id: Types.ObjectId })[]>()
      .exec();
    if (rows.length === 0) return [];

    const history = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = `${row.teacherId}:${row.groupId}`;
      history.set(key, [...(history.get(key) ?? []), row]);
    }

    const groupIds = [...new Set(rows.map((row) => String(row.groupId)))];
    const groups = await this.groupModel
      .find({ _id: { $in: groupIds.map(oid) }, organizationId: oid(organizationId), status: { $ne: GroupStatus.CANCELLED } })
      .select(`${GROUP_LABEL_FIELDS} estimatedEndDate`)
      .populate(GROUP_LABEL_POPULATE)
      .lean<(GroupLabelSource & { _id: Types.ObjectId; estimatedEndDate?: Date | null })[]>()
      .exec();
    const groupById = new Map(groups.map((g) => [String(g._id), g]));

    const items: Omit<PayrollDueItem, 'teacherName'>[] = [];
    for (const versions of history.values()) {
      versions.forEach((row, index) => {
        if (row.model !== GroupPayModel.FIXED_PER_GROUP) return;
        const group = groupById.get(String(row.groupId));
        if (!group) return;

        // The rule stands until the next one replaces it or it is withdrawn, whichever comes first.
        const ends: Date[] = [];
        const nextVersionStart = versions[index + 1]?.effectiveFrom;
        if (nextVersionStart) ends.push(nextVersionStart);
        if (row.endedAt) ends.push(row.endedAt);
        const until = ends.length > 0 ? day(new Date(Math.min(...ends.map((d) => d.getTime())))) : null;

        for (const payment of monthlyPayments({
          start: day(row.effectiveFrom),
          until,
          groupEnd: group.estimatedEndDate ? day(group.estimatedEndDate) : null,
          from,
          to,
        })) {
          items.push({
            teacherId: String(row.teacherId),
            groupId: String(row.groupId),
            groupName: groupLabel(group),
            amount: row.rate,
            currency: row.currency,
            ...payment,
          });
        }
      });
    }
    if (items.length === 0) return [];

    const users = await this.userModel
      .find({ _id: { $in: [...new Set(items.map((i) => i.teacherId))].map(oid) }, organizationId: oid(organizationId) })
      .select('firstName lastName')
      .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string }[]>()
      .exec();
    const nameOf = (id: string) => {
      const user = users.find((u) => String(u._id) === id);
      return `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || id;
    };

    return items
      .map((item) => ({ ...item, teacherName: nameOf(item.teacherId) }))
      .toSorted((a, b) => a.payDate.localeCompare(b.payDate) || a.teacherName.localeCompare(b.teacherName));
  }
}
