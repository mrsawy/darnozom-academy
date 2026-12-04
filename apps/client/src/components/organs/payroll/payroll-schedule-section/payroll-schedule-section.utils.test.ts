import { describe, expect, it } from 'vitest';
import {
  defaultScheduleRange,
  isScheduleRangeValid,
  toDateInputValue,
} from './payroll-schedule-section.utils';

describe('payroll schedule range helpers', () => {
  it('formats a local day as YYYY-MM-DD', () => {
    expect(toDateInputValue(new Date(2026, 11, 4))).toBe('2026-12-04');
  });

  it('defaults to the current month and the next two', () => {
    expect(defaultScheduleRange(new Date(2026, 11, 4))).toEqual({
      from: '2026-12-01',
      to: '2027-02-28',
    });
  });

  it('accepts an ordered range of up to a year', () => {
    expect(isScheduleRangeValid('2026-12-06', '2026-12-06')).toBe(true);
    expect(isScheduleRangeValid('2026-12-06', '2027-12-06')).toBe(true);
  });

  it('rejects missing, reversed or over-long ranges', () => {
    expect(isScheduleRangeValid('', '2026-12-06')).toBe(false);
    expect(isScheduleRangeValid('2026-12-06', '2026-12-05')).toBe(false);
    expect(isScheduleRangeValid('2026-12-06', '2027-12-07')).toBe(false);
  });
});
