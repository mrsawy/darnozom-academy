import { Types } from 'mongoose';
import { editDistance, fuzzyScore, normalizeSearchText } from './fuzzy-user-search';

const user = (over: Record<string, string>) => ({ _id: new Types.ObjectId(), ...over });

describe('fuzzy user search', () => {
  it('counts typos, including swapped neighbours', () => {
    expect(editDistance('ahmed', 'ahmed', 2)).toBe(0);
    expect(editDistance('ahmed', 'ahmad', 2)).toBe(1);
    expect(editDistance('ahmed', 'amhed', 2)).toBe(1);
    expect(editDistance('ahmed', 'mohamed', 1)).toBeGreaterThan(1);
  });

  it('folds Arabic letter variants and marks', () => {
    expect(normalizeSearchText('أَحمد')).toBe(normalizeSearchText('احمد'));
    expect(normalizeSearchText('مريم')).toBe(normalizeSearchText('مريم'));
    expect(normalizeSearchText('فاطمة')).toBe(normalizeSearchText('فاطمه'));
  });

  it('matches small typos, unfinished words, and every word of the query', () => {
    const u = user({ firstName: 'Ahmed', lastName: 'Youssef', email: 'a.youssef@x.com' });
    expect(fuzzyScore('ahmd', u)).not.toBeNull();
    expect(fuzzyScore('youssf ahmed', u)).not.toBeNull();
    expect(fuzzyScore('yous', u)).toBe(0);
    expect(fuzzyScore('ahmed hassan', u)).toBeNull();
  });

  it('does not guess on very short words and ranks exact hits first', () => {
    const u = user({ firstName: 'Omar' });
    expect(fuzzyScore('omr', u)).toBeNull();
    expect(fuzzyScore('omar', u)).toBe(0);
    expect(fuzzyScore('omer', u)).toBe(1);
  });

  it('matches phones by digits however they are typed', () => {
    const u = user({ firstName: 'Sara', phone: '+201001234567' });
    expect(fuzzyScore('0100 123', u)).toBe(0);
    expect(fuzzyScore('0111999', u)).toBeNull();
    expect(fuzzyScore('100123', u)).toBe(0);
  });

  it('matches Arabic names with a typo', () => {
    const u = user({ firstName: 'عبدالرحمن', lastName: 'اختبار' });
    expect(fuzzyScore('عبدالرحمان', u)).not.toBeNull();
  });
});
