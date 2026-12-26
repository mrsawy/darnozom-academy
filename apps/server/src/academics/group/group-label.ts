const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Fields a query must select, and populate, for `groupLabel` to have everything it needs. */
export const GROUP_LABEL_FIELDS = 'programId levelId schedule';
export const GROUP_LABEL_POPULATE = [
  { path: 'program', select: 'name' },
  { path: 'level', select: 'name' },
];

export interface GroupLabelSource {
  program?: { name?: string } | null;
  level?: { name?: string } | null;
  schedule?: { dayOfWeek: number; startTime: string }[] | null;
}

/** A group has no name of its own: it reads as "Program · Level · Sun 18:00, Tue 18:00". */
export function groupLabel(group: GroupLabelSource | null | undefined): string {
  if (!group) return '';
  const slots = (group.schedule ?? [])
    .toSorted((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
    .map((slot) => `${DAYS[slot.dayOfWeek] ?? slot.dayOfWeek} ${slot.startTime}`)
    .join(', ');
  return [group.program?.name, group.level?.name, slots].filter(Boolean).join(' · ');
}
