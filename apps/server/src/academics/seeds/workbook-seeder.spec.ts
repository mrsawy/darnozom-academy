import { dedupeGroups, nameKey, parseSlot, workbookPrograms } from './workbook-seeder';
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

  it('drops the group row typed twice', () => {
    expect(WORKBOOK_GROUPS).toHaveLength(16);
    const unique = dedupeGroups(WORKBOOK_GROUPS);
    expect(unique).toHaveLength(15);
    expect(unique.map((row) => row.no)).not.toContain(3);
  });

  it('gives every seeded course a unique name within its program', () => {
    for (const program of workbookPrograms().programs) {
      const names = program.courses.map((course) => course.name);
      expect(new Set(names).size).toBe(names.length);
    }
  });
});
