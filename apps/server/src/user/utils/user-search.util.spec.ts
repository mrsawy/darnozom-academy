import { buildUserSearch } from './user-search.util';

describe('buildUserSearch', () => {
  it('returns null for an empty text', () => {
    expect(buildUserSearch('  ')).toBeNull();
    expect(buildUserSearch(undefined)).toBeNull();
  });

  it('needs every word to match one of name, username, email or phone', () => {
    const search = buildUserSearch('ahmed youssef');
    expect(search?.$and).toHaveLength(2);
    const fields = (search!.$and[0].$or as Record<string, unknown>[]).flatMap((c) => Object.keys(c));
    expect(fields).toEqual(['firstName', 'lastName', 'username', 'email', 'phone']);
  });

  it('also tries the digits of a spaced phone number and escapes regex characters', () => {
    const [word] = buildUserSearch('0100-123.4')!.$and;
    const patterns = (word.$or as { phone: { $regex: string } }[]).map((c) => c.phone?.$regex).filter(Boolean);
    expect(patterns).toEqual(['0100-123\\.4', '01001234']);
  });
});
