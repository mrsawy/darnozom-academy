import { withSheetSlots, mergeGroups, nameKey, parseSlot, workbookPrograms } from './workbook-seeder';
import { WORKBOOK_GROUPS } from './workbook-data.config';

describe('workbook seeder helpers', () => {
  it('reads Arabic day and 12-hour time', () => {
    expect(parseSlot('السبت ١٢:٣٠م')).toEqual({ dayOfWeek: 6, startTime: '12:30' });
    expect(parseSlot('الثلاثاء ٥م')).toEqual({ dayOfWeek: 2, startTime: '17:00' });
    expect(parseSlot('السبت ١٠:٣٠ص')).toEqual({ dayOfWeek: 6, startTime: '10:30' });
    expect(parseSlot('الأحد ١٢ص')).toEqual({ dayOfWeek: 0, startTime: '00:00' });
    expect(parseSlot('')).toBeNull();
  });

  it('treats the sheet spelling variants of one teacher as the same name', () => {
    expect(nameKey('آيه زكي')).toBe(nameKey('آية ذكي'));
    expect(nameKey('اسماء زكي')).toBe(nameKey('أسماء ذكي'));
    expect(nameKey('آيه زكي')).not.toBe(nameKey('آيه فرج'));
  });

  it('folds the sheet rows of one group (several days, repeated, or missing a time) into one', () => {
    expect(WORKBOOK_GROUPS).toHaveLength(16);
    const groups = mergeGroups(WORKBOOK_GROUPS);
    expect(groups).toHaveLength(11);
    const byNumber = (no: number) => groups.find((group) => group.numbers.includes(no))!;
    expect(byNumber(5).numbers).toEqual([5, 6]);
    expect(byNumber(5).slots).toEqual(['الأحد ٥م', 'الثلاثاء ٥:٣٠م']);
    expect(byNumber(2).numbers).toEqual([2, 3]);
    expect(byNumber(2).slots).toEqual(['الثلاثاء ٥م']);
    expect(byNumber(4).numbers).toEqual([4, 15]);
    expect(byNumber(10).numbers).toEqual([10, 16]);
  });

  it('gives every seeded course a unique name within its program', () => {
    for (const program of workbookPrograms().programs) {
      const names = program.courses.map((course) => course.name);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('adds the sheet slots a group lacks and keeps the ones it has', () => {
    const current = [{ dayOfWeek: 0, startTime: '17:00', durationMinutes: 45 }];
    const result = withSheetSlots(current, [
      { dayOfWeek: 0, startTime: '17:00' },
      { dayOfWeek: 2, startTime: '17:30' },
    ]);
    expect(result).toEqual([
      { dayOfWeek: 0, startTime: '17:00', durationMinutes: 45 },
      { dayOfWeek: 2, startTime: '17:30', durationMinutes: 60 },
    ]);
  });
});
