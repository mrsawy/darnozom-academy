export interface LevelForMerge {
  id: string;
  name: string;
  ageRangeIds: string[];
  /** How many groups, courses, certificates and templates point at this level. */
  references: number;
  createdAt: number;
}

export interface LevelMergePlan {
  keep: LevelForMerge;
  drop: LevelForMerge[];
  /** Every age range of the merged levels. */
  ageRangeIds: string[];
}

/** Same level by name: ignores case, spacing, Arabic diacritics and tatweel. */
export function levelNameKey(name: string): string {
  return name
    .normalize('NFKC')
    .replaceAll(/[ً-ٰٟـ]/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Groups levels that are the same by name; each group keeps the richest one and drops the rest. */
export function planLevelMerges(levels: LevelForMerge[]): LevelMergePlan[] {
  const byName = new Map<string, LevelForMerge[]>();
  for (const level of levels) {
    const key = levelNameKey(level.name);
    byName.set(key, [...(byName.get(key) ?? []), level]);
  }
  const plans: LevelMergePlan[] = [];
  for (const same of byName.values()) {
    if (same.length < 2) continue;
    const ranked = same.toSorted(
      (a, b) => b.ageRangeIds.length - a.ageRangeIds.length || b.references - a.references || a.createdAt - b.createdAt || a.id.localeCompare(b.id)
    );
    const [keep, ...drop] = ranked;
    plans.push({ keep, drop, ageRangeIds: [...new Set(ranked.flatMap((level) => level.ageRangeIds))] });
  }
  return plans;
}
