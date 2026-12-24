/** The filters every attendance tab shares. `to` is already exclusive (the chosen day plus one). */
export interface AttendanceFilters {
  groupId?: string;
  from?: string;
  to?: string;
}

export const ALL = 'all';
const DAY_MS = 24 * 60 * 60 * 1000;
export const toDateInput = (date: Date) => date.toISOString().slice(0, 10);

/** The default range: the last 30 days. */
export const defaultFrom = () => toDateInput(new Date(Date.now() - 30 * DAY_MS));

/** The day the user picked is included, so the exclusive bound is the next day. */
export const exclusiveEnd = (to: string) => toDateInput(new Date(new Date(to).getTime() + DAY_MS));

export const formatRate = (rate: number | null | undefined) =>
  rate === null || rate === undefined ? '—' : `${Math.round(rate * 100)}%`;
