import { DateTime } from 'luxon';
import { GroupPayModel, PayrollErrors, SessionStatus, TeacherPayModel } from '@darnozom/shared-types';

export function getMonthInterval(month: string, timezone = 'UTC'): { start: Date; end: Date } {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) {
    throw new Error(PayrollErrors.INVALID_MONTH);
  }

  const year = Number.parseInt(match[1], 10);
  const monthNum = Number.parseInt(match[2], 10);

  if (monthNum < 1 || monthNum > 12) {
    throw new Error(PayrollErrors.INVALID_MONTH);
  }

  const startDt = DateTime.fromObject({ year, month: monthNum, day: 1 }, { zone: timezone }).startOf('day');
  if (!startDt.isValid) {
    throw new Error(PayrollErrors.INVALID_MONTH);
  }

  const endDt = startDt.plus({ months: 1 });

  return {
    start: startDt.toJSDate(),
    end: endDt.toJSDate(),
  };
}

export interface ICountableSessionCandidate {
  status: SessionStatus | string;
  disputed?: boolean;
  teacherId: { toString(): string } | string;
  startsAt: Date | string;
}

export function isSessionCountable(session: ICountableSessionCandidate, targetTeacherId: string, monthInterval: { start: Date; end: Date }): boolean {
  if (session.status !== SessionStatus.COMPLETED) {
    return false;
  }

  if (session.disputed) {
    return false;
  }

  if (session.teacherId.toString() !== targetTeacherId.toString()) {
    return false;
  }

  const startsAt = session.startsAt instanceof Date ? session.startsAt : new Date(session.startsAt);
  if (startsAt < monthInterval.start || startsAt >= monthInterval.end) {
    return false;
  }

  return true;
}

export interface IPayrollBasis {
  sessions: number;
  minutes: number;
  students: number;
  revenue: number;
}

function roundToTwo(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function calculateBaseAmount(model: TeacherPayModel, rate: number, basis: IPayrollBasis): number {
  if (rate < 0) {
    throw new Error(PayrollErrors.INVALID_PAY_RATE);
  }

  switch (model) {
    case TeacherPayModel.FIXED: {
      return roundToTwo(rate);
    }
    case TeacherPayModel.PER_SESSION: {
      return roundToTwo(rate * basis.sessions);
    }
    case TeacherPayModel.PER_HOUR: {
      return roundToTwo(rate * (basis.minutes / 60));
    }
    case TeacherPayModel.PER_STUDENT: {
      return roundToTwo(rate * basis.students);
    }
    case TeacherPayModel.REVENUE_SHARE: {
      if (rate > 100) {
        throw new Error(PayrollErrors.INVALID_PAY_RATE);
      }
      return roundToTwo((rate / 100) * basis.revenue);
    }
    default: {
      throw new Error(PayrollErrors.INVALID_PAY_MODEL);
    }
  }
}

export interface IGroupPayBasis {
  /** Active subscriptions touching the group during the month. */
  subscriptions: number;
  /** Subscription money collected for the group in the month, in major units. */
  collected: number;
}

/** Pay for one group for one month. `rate` is a percentage for PERCENT_OF_SUBSCRIPTIONS, an amount otherwise. */
export function calculateGroupAmount(model: GroupPayModel, rate: number, basis: IGroupPayBasis): number {
  if (rate < 0) {
    throw new Error(PayrollErrors.INVALID_PAY_RATE);
  }

  switch (model) {
    case GroupPayModel.FIXED_PER_GROUP: {
      return roundToTwo(rate);
    }
    case GroupPayModel.FIXED_PER_SUBSCRIPTION: {
      return roundToTwo(rate * basis.subscriptions);
    }
    case GroupPayModel.PERCENT_OF_SUBSCRIPTIONS: {
      if (rate > 100) {
        throw new Error(PayrollErrors.INVALID_PAY_RATE);
      }
      return roundToTwo((rate / 100) * basis.collected);
    }
    default: {
      throw new Error(PayrollErrors.INVALID_PAY_MODEL);
    }
  }
}

/** Base pay plus bonuses minus deductions. */
export function calculateTotal(
  baseAmount: number,
  bonuses: { amount: number }[],
  deductions: { amount: number }[] = []
): number {
  const bonusTotal = bonuses.reduce((acc, b) => acc + (b.amount || 0), 0);
  const deductionTotal = deductions.reduce((acc, d) => acc + (d.amount || 0), 0);
  return roundToTwo(baseAmount + bonusTotal - deductionTotal);
}

export interface IPaymentWindow {
  /** YYYY-MM-DD the pay rule takes effect; the first monthly period starts here. */
  start: string;
  /** YYYY-MM-DD, exclusive: the day the rule is replaced or withdrawn. */
  until?: string | null;
  /** YYYY-MM-DD, inclusive: the last day the group runs. */
  groupEnd?: string | null;
  /** The range being looked at, YYYY-MM-DD, both ends included. */
  from: string;
  to: string;
}

/** One month of work and the day it is paid (the day after the period ends). All YYYY-MM-DD. */
export interface IMonthlyPayment {
  periodStart: string;
  periodEnd: string;
  payDate: string;
}

/**
 * A monthly rule that starts on the 6th covers 6th to 5th each month and pays on the next 6th, so the first
 * payment of a rule starting 6 Dec is on 6 Jan. A range shows the payments whose pay date falls in it; a range
 * with no pay date but inside a period shows that period's upcoming payment instead. A month too short for the
 * start day uses its last day. Pure calendar dates, no timezone.
 */
export function monthlyPayments(window: IPaymentWindow): IMonthlyPayment[] {
  const utc = { zone: 'utc' };
  const start = DateTime.fromISO(window.start, utc);
  const from = DateTime.fromISO(window.from, utc);
  const to = DateTime.fromISO(window.to, utc);
  const until = window.until ? DateTime.fromISO(window.until, utc) : null;
  const groupEnd = window.groupEnd ? DateTime.fromISO(window.groupEnd, utc) : null;

  const periods: IMonthlyPayment[] = [];
  // Start a month early: a period that began before the range can still be paid inside it.
  const firstPeriod = Math.max(0, Math.floor(from.diff(start, 'months').months) - 1);
  for (let k = firstPeriod; ; k += 1) {
    const periodStart = start.plus({ months: k });
    if (periodStart > to) break;
    const payDate = start.plus({ months: k + 1 });
    const ruleActive = !until || periodStart < until;
    const groupRunning = !groupEnd || periodStart <= groupEnd;
    if (ruleActive && groupRunning) {
      periods.push({
        periodStart: periodStart.toISODate() as string,
        periodEnd: payDate.minus({ days: 1 }).toISODate() as string,
        payDate: payDate.toISODate() as string,
      });
    }
  }

  const payingInRange = periods.filter((p) => p.payDate >= window.from && p.payDate <= window.to);
  if (payingInRange.length > 0) return payingInRange;
  return periods.filter((p) => p.periodStart <= window.to && p.periodEnd >= window.from);
}
