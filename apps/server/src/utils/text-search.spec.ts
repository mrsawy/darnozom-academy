import { buildTextSearch, matchesText, typoTolerantPattern } from './text-search';

const test = (word: string, value: string) => new RegExp(typoTolerantPattern(word), 'i').test(value);

describe('typoTolerantPattern', () => {
  it('matches the word and one typo of it', () => {
    expect(test('ahmed', 'Ahmed Youssef')).toBe(true);
    expect(test('ahmad', 'Ahmed')).toBe(true); // wrong letter
    expect(test('ahmd', 'Ahmed')).toBe(true); // missing letter
    expect(test('ahmeed', 'Ahmed')).toBe(true); // extra letter
    expect(test('amhed', 'Ahmed')).toBe(true); // swapped neighbours
  });

  it('does not match two typos and keeps short words exact', () => {
    expect(test('ahmxx', 'Ahmed')).toBe(false);
    expect(test('omr', 'Omar')).toBe(false);
    expect(test('omar', 'Omar')).toBe(true);
  });

  it('treats regex characters literally', () => {
    expect(test('a.b*c', 'a.b*c')).toBe(true);
    expect(test('a.b*c', 'axbbbc')).toBe(false);
  });

  it('folds Arabic letter variants', () => {
    expect(test('احمد', 'أحمد')).toBe(true);
    expect(test('فاطمه', 'فاطمة')).toBe(true);
    expect(test('عبدالرحمان', 'عبدالرحمن')).toBe(true);
  });
});

describe('buildTextSearch / matchesText', () => {
  it('needs every word to match one of the fields', () => {
    const search = buildTextSearch('quran memo', ['name', 'description']);
    expect(search?.$and).toHaveLength(2);
    expect(search?.$and[0].$or).toHaveLength(2);
    expect(buildTextSearch(' ', ['name'])).toBeNull();
    expect(buildTextSearch('x', [])).toBeNull();
  });

  it('matches loaded values with typos too', () => {
    expect(matchesText('qurn memorization', 'Quran memorization course')).toBe(true);
    expect(matchesText('algebra', 'Quran memorization course')).toBe(false);
  });
});
