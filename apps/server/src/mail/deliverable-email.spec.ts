import { isDeliverableEmail } from './deliverable-email';

describe('isDeliverableEmail', () => {
  it('accepts real addresses', () => {
    expect(isDeliverableEmail('student@gmail.com')).toBe(true);
    expect(isDeliverableEmail('info@islamleadersacademy.com')).toBe(true);
  });

  it('rejects placeholder and reserved domains used by imported accounts', () => {
    expect(isDeliverableEmail('ahmed.123@example.com')).toBe(false);
    expect(isDeliverableEmail('a@EXAMPLE.org')).toBe(false);
    expect(isDeliverableEmail('a@school.test')).toBe(false);
    expect(isDeliverableEmail('a@host.local')).toBe(false);
  });

  it('rejects empty or malformed values', () => {
    expect(isDeliverableEmail(undefined)).toBe(false);
    expect(isDeliverableEmail('')).toBe(false);
    expect(isDeliverableEmail('no-at-sign')).toBe(false);
    expect(isDeliverableEmail('a@localhost')).toBe(false);
  });
});
