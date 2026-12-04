/** YYYY-MM-DD of a local calendar day, the format date inputs use. */
export function toDateInputValue(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The current month and the next two: enough to see what is owed now and what is coming. */
export function defaultScheduleRange(now: Date): { from: string; to: string } {
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 3, 0);
  return { from: toDateInputValue(first), to: toDateInputValue(last) };
}

/** Both days chosen, in order, and no more than a year apart (the server enforces the same limit). */
export function isScheduleRangeValid(from: string, to: string): boolean {
  if (!from || !to || to < from) return false;
  const limit = new Date(`${from}T00:00:00Z`);
  limit.setUTCFullYear(limit.getUTCFullYear() + 1);
  return new Date(`${to}T00:00:00Z`).getTime() <= limit.getTime();
}
