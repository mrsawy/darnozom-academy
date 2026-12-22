import { ACADEMY_GROUPS } from './academy-groups-data.config';
import { academyGroupName, placeGroup, studentKey } from './academy-groups-seeder';
import { parseSlot, workbookPrograms } from './workbook-seeder';

describe('academy groups workbook', () => {
  it('lists each group once, with a readable weekly slot per meeting', () => {
    expect(ACADEMY_GROUPS).toHaveLength(72);
    expect(new Set(ACADEMY_GROUPS.map(academyGroupName)).size).toBe(ACADEMY_GROUPS.length);
    for (const group of ACADEMY_GROUPS) {
      expect(group.slots.length).toBeGreaterThan(0);
      for (const slot of group.slots) expect(parseSlot(slot)).not.toBeNull();
    }
  });

  it('keeps every day of a group that meets more than once', () => {
    const group = ACADEMY_GROUPS.find((candidate) => candidate.title === 'قرآن - مريم عبد الرحمن / اسامة')!;
    expect(group.slots).toEqual(['السبت ٢م', 'الاثنين ٨م', 'الخميس ٨م']);
    expect(group.students).toEqual(['مريم عبد الرحمن', 'اسامة']);
  });

  it('reads the Monday slot written as 2.5 as 2:30 pm, like its Thursday twin', () => {
    const group = ACADEMY_GROUPS.find((candidate) => candidate.title === 'قرآن جزء عم - إياد')!;
    expect(group.slots.map((slot) => parseSlot(slot))).toEqual([
      { dayOfWeek: 1, startTime: '14:30' },
      { dayOfWeek: 4, startTime: '14:30' },
    ]);
  });

  it('places every group on a course the catalog seeds', () => {
    const quranCourses = new Set(workbookPrograms().programs.find((program) => program.name === 'القرآن الكريم')!.courses.map((c) => c.name));
    for (const group of ACADEMY_GROUPS) {
      const placement = placeGroup(group.title);
      if (placement.kind === 'quran') expect(quranCourses.has(placement.course)).toBe(true);
    }
  });

  it('tells Sharia groups from Quran halaqat by their title', () => {
    expect(placeGroup('صغيري المصلي الراوند ال14')).toEqual({ kind: 'sharia', template: 2 });
    expect(placeGroup('السيرة العهد المدني - سجي')).toEqual({ kind: 'sharia', template: 11 });
    expect(placeGroup('قرآن جزء تبارك - زين')).toEqual({ kind: 'quran', course: 'حفظ جزء تبارك' });
    expect(placeGroup('قرآن - كارما')).toEqual({ kind: 'quran', course: 'حفظ القرآن الكريم' });
  });

  it('matches an account by name whether or not it carries the placeholder family name', () => {
    expect(studentKey('حبيبة اختبار')).toBe(studentKey('حبيبة'));
    expect(studentKey('حمزة مصطفي')).not.toBe(studentKey('حمزة'));
  });
});
