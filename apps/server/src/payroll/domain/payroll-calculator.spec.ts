import { GroupPayModel, SessionStatus, TeacherPayModel, PayrollErrors } from '@darnozom/shared-types';
import {
  calculateBaseAmount,
  calculateGroupAmount,
  calculateTotal,
  getMonthInterval,
  isSessionCountable,
  monthlyPayments,
} from './payroll-calculator';

describe('payroll-calculator', () => {
  describe('getMonthInterval', () => {
    it('computes exact UTC start and end for a UTC month', () => {
      const { start, end } = getMonthInterval('2026-10', 'UTC');
      expect(start.toISOString()).toBe('2026-10-01T00:00:00.000Z');
      expect(end.toISOString()).toBe('2026-11-01T00:00:00.000Z');
    });

    it('computes timezone-shifted boundaries (e.g. Asia/Riyadh UTC+3)', () => {
      const { start, end } = getMonthInterval('2026-10', 'Asia/Riyadh');
      // 2026-10-01 00:00 in Riyadh is 2026-09-30 21:00 UTC
      expect(start.toISOString()).toBe('2026-09-30T21:00:00.000Z');
      // 2026-11-01 00:00 in Riyadh is 2026-10-31 21:00 UTC
      expect(end.toISOString()).toBe('2026-10-31T21:00:00.000Z');
    });

    it('throws INVALID_MONTH for malformed month string', () => {
      expect(() => getMonthInterval('invalid')).toThrow(PayrollErrors.INVALID_MONTH);
      expect(() => getMonthInterval('2026-13')).toThrow(PayrollErrors.INVALID_MONTH);
      expect(() => getMonthInterval('2026-00')).toThrow(PayrollErrors.INVALID_MONTH);
    });
  });

  describe('isSessionCountable', () => {
    const interval = {
      start: new Date('2026-10-01T00:00:00.000Z'),
      end: new Date('2026-11-01T00:00:00.000Z'),
    };
    const teacherId = 'teacher-123';

    it('returns true for a completed, non-disputed session within the month for this teacher', () => {
      const session = {
        status: SessionStatus.COMPLETED,
        disputed: false,
        teacherId,
        startsAt: new Date('2026-10-15T10:00:00.000Z'),
      };
      expect(isSessionCountable(session, teacherId, interval)).toBe(true);
    });

    it('returns false if session status is not COMPLETED', () => {
      const session = {
        status: SessionStatus.SCHEDULED,
        disputed: false,
        teacherId,
        startsAt: new Date('2026-10-15T10:00:00.000Z'),
      };
      expect(isSessionCountable(session, teacherId, interval)).toBe(false);
    });

    it('returns false if session is disputed', () => {
      const session = {
        status: SessionStatus.COMPLETED,
        disputed: true,
        teacherId,
        startsAt: new Date('2026-10-15T10:00:00.000Z'),
      };
      expect(isSessionCountable(session, teacherId, interval)).toBe(false);
    });

    it('returns false if session is for another teacher', () => {
      const session = {
        status: SessionStatus.COMPLETED,
        disputed: false,
        teacherId: 'other-teacher',
        startsAt: new Date('2026-10-15T10:00:00.000Z'),
      };
      expect(isSessionCountable(session, teacherId, interval)).toBe(false);
    });

    it('returns false if session starts outside the month interval', () => {
      const before = {
        status: SessionStatus.COMPLETED,
        disputed: false,
        teacherId,
        startsAt: new Date('2026-09-30T23:59:59.999Z'),
      };
      const after = {
        status: SessionStatus.COMPLETED,
        disputed: false,
        teacherId,
        startsAt: new Date('2026-11-01T00:00:00.000Z'),
      };
      expect(isSessionCountable(before, teacherId, interval)).toBe(false);
      expect(isSessionCountable(after, teacherId, interval)).toBe(false);
    });
  });

  describe('calculateBaseAmount', () => {
    const basis = {
      sessions: 12,
      minutes: 720, // 12 hours
      students: 25,
      revenue: 5000,
    };

    it('calculates FIXED pay regardless of sessions held', () => {
      expect(calculateBaseAmount(TeacherPayModel.FIXED, 1500, basis)).toBe(1500);
      expect(calculateBaseAmount(TeacherPayModel.FIXED, 1500, { ...basis, sessions: 0 })).toBe(1500);
    });

    it('calculates PER_SESSION pay', () => {
      expect(calculateBaseAmount(TeacherPayModel.PER_SESSION, 50, basis)).toBe(600); // 50 * 12
    });

    it('calculates PER_HOUR pay from session minutes', () => {
      expect(calculateBaseAmount(TeacherPayModel.PER_HOUR, 40, basis)).toBe(480); // 40 * (720 / 60) = 480
    });

    it('calculates PER_STUDENT pay from active student count', () => {
      expect(calculateBaseAmount(TeacherPayModel.PER_STUDENT, 30, basis)).toBe(750); // 30 * 25
    });

    it('calculates REVENUE_SHARE pay percentage', () => {
      expect(calculateBaseAmount(TeacherPayModel.REVENUE_SHARE, 20, basis)).toBe(1000); // 20% of 5000 = 1000
    });

    it('rounds to 2 decimal places', () => {
      // 12.3333... -> 12.33
      expect(calculateBaseAmount(TeacherPayModel.PER_HOUR, 37, { ...basis, minutes: 20 })).toBe(12.33);
    });

    it('throws on negative rate or invalid revenue share percentage', () => {
      expect(() => calculateBaseAmount(TeacherPayModel.FIXED, -10, basis)).toThrow(PayrollErrors.INVALID_PAY_RATE);
      expect(() => calculateBaseAmount(TeacherPayModel.REVENUE_SHARE, 105, basis)).toThrow(PayrollErrors.INVALID_PAY_RATE);
    });
  });

  describe('calculateTotal', () => {
    it('sums baseAmount and bonuses', () => {
      const bonuses = [{ amount: 100.5 }, { amount: 50.25 }];
      expect(calculateTotal(1000, bonuses)).toBe(1150.75);
    });

    it('handles empty bonuses', () => {
      expect(calculateTotal(1000, [])).toBe(1000);
    });

    it('subtracts deductions', () => {
      expect(calculateTotal(1000, [{ amount: 100 }], [{ amount: 250.5 }])).toBe(849.5);
    });
  });

  describe('calculateGroupAmount', () => {
    const basis = { subscriptions: 4, collected: 1250.5 };

    it('FIXED_PER_GROUP ignores the basis', () => {
      expect(calculateGroupAmount(GroupPayModel.FIXED_PER_GROUP, 300, basis)).toBe(300);
    });

    it('FIXED_PER_SUBSCRIPTION multiplies by active subscriptions', () => {
      expect(calculateGroupAmount(GroupPayModel.FIXED_PER_SUBSCRIPTION, 25.5, basis)).toBe(102);
    });

    it('PERCENT_OF_SUBSCRIPTIONS takes the percentage of what was collected, rounded to cents', () => {
      expect(calculateGroupAmount(GroupPayModel.PERCENT_OF_SUBSCRIPTIONS, 30, basis)).toBe(375.15);
    });

    it('pays nothing on a percentage when nothing was collected', () => {
      expect(calculateGroupAmount(GroupPayModel.PERCENT_OF_SUBSCRIPTIONS, 30, { subscriptions: 2, collected: 0 })).toBe(0);
    });

    it('rejects a negative rate or a percentage over 100', () => {
      expect(() => calculateGroupAmount(GroupPayModel.FIXED_PER_GROUP, -1, basis)).toThrow(PayrollErrors.INVALID_PAY_RATE);
      expect(() => calculateGroupAmount(GroupPayModel.PERCENT_OF_SUBSCRIPTIONS, 101, basis)).toThrow(PayrollErrors.INVALID_PAY_RATE);
    });
  });
});

describe('monthlyPayments', () => {
  // A rule that starts on 6 Dec 2026 earns a monthly period each time; each period is paid on its last day + 1,
  // i.e. 6 Jan pays 6 Dec–5 Jan, 6 Feb pays 6 Jan–5 Feb.
  const rule = { start: '2026-12-06' };
  const jan = { periodStart: '2026-12-06', periodEnd: '2027-01-05', payDate: '2027-01-06' };
  const feb = { periodStart: '2027-01-06', periodEnd: '2027-02-05', payDate: '2027-02-06' };
  const mar = { periodStart: '2027-02-06', periodEnd: '2027-03-05', payDate: '2027-03-06' };

  it('lists each pay date that falls inside the range, once each', () => {
    expect(monthlyPayments({ ...rule, from: '2026-12-01', to: '2027-02-28' })).toEqual([jan, feb]);
  });

  it('does not list the start day itself as a payment when later pay dates are in range', () => {
    const payDates = monthlyPayments({ ...rule, from: '2026-12-06', to: '2027-02-28' }).map((p) => p.payDate);
    expect(payDates).toEqual(['2027-01-06', '2027-02-06']);
  });

  it('includes a pay date that lands exactly on either end of the range', () => {
    expect(monthlyPayments({ ...rule, from: '2027-01-06', to: '2027-01-06' })).toEqual([jan]);
    expect(monthlyPayments({ ...rule, from: '2027-02-06', to: '2027-02-06' })).toEqual([feb]);
  });

  it('shows the upcoming payment when the range has no pay date but overlaps a period', () => {
    expect(monthlyPayments({ ...rule, from: '2026-12-06', to: '2026-12-20' })).toEqual([jan]);
    expect(monthlyPayments({ ...rule, from: '2027-01-10', to: '2027-01-20' })).toEqual([feb]);
  });

  it('shows nothing before the rule starts', () => {
    expect(monthlyPayments({ ...rule, from: '2026-11-01', to: '2026-12-05' })).toEqual([]);
  });

  it('keeps the earlier periods of a rule that has since been replaced (until is exclusive)', () => {
    // Replaced on 6 Feb: the 6 Dec and 6 Jan periods stood, the period starting 6 Feb belongs to the new rule.
    expect(monthlyPayments({ ...rule, until: '2027-02-06', from: '2026-12-01', to: '2027-04-30' })).toEqual([jan, feb]);
  });

  it('stops starting periods after the group ends (groupEnd is inclusive)', () => {
    expect(monthlyPayments({ ...rule, groupEnd: '2027-02-06', from: '2026-12-01', to: '2027-05-31' })).toEqual([jan, feb, mar]);
  });

  it('uses the last day of a short month when the start day does not exist in it', () => {
    const payDates = monthlyPayments({ start: '2026-12-31', from: '2027-01-01', to: '2027-03-31' }).map((p) => p.payDate);
    expect(payDates).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('finds pay dates in a range that begins long after the rule started', () => {
    const payDates = monthlyPayments({ start: '2025-01-15', from: '2026-12-10', to: '2027-01-20' }).map((p) => p.payDate);
    expect(payDates).toEqual(['2026-12-15', '2027-01-15']);
  });
});
