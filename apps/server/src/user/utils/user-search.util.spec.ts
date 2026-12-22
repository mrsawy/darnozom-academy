import { buildUserSearch } from './user-search.util';

describe('buildUserSearch', () => {
  it('returns null for an empty text', () => {
    expect(buildUserSearch('  ')).toBeNull();
    expect(buildUserSearch(undefined)).toBeNull();
  });

  it('needs every word to match one of name, username or email', () => {
    const search = buildUserSearch('ahmed youssef');
    expect(search?.$and).toHaveLength(2);
    const fields = search!.$and[0].$or.flatMap((c) => Object.keys(c));
    expect(fields).toEqual(['firstName', 'lastName', 'username', 'email']);
  });

  it('also matches the digits of a spaced phone number', () => {
    const [word] = buildUserSearch('0100-123 ')!.$and;
    expect(word.$or.at(-1)).toEqual({ phone: { $regex: '0100123', $options: 'i' } });
  });
});
