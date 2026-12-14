import { stripPort, trimChar, trimLeadingChar, trimTrailingChar } from './string-trim.utils';

describe('string-trim utils', () => {
  it('trims trailing, leading and both ends of a single character', () => {
    expect(trimTrailingChar('https://a.com///', '/')).toBe('https://a.com');
    expect(trimTrailingChar('abc', '/')).toBe('abc');
    expect(trimTrailingChar('///', '/')).toBe('');
    expect(trimLeadingChar('--a-b--', '-')).toBe('a-b--');
    expect(trimChar('--a-b--', '-')).toBe('a-b');
    expect(trimChar('___', '_')).toBe('');
  });

  it('strips only a trailing numeric port', () => {
    expect(stripPort('example.com:443')).toBe('example.com');
    expect(stripPort('example.com')).toBe('example.com');
    expect(stripPort('example.com:')).toBe('example.com:');
    expect(stripPort('example.com:80a')).toBe('example.com:80a');
    expect(stripPort('[::1]')).toBe('[::1]');
    expect(stripPort('[::1]:3000')).toBe('[::1]');
  });
});
