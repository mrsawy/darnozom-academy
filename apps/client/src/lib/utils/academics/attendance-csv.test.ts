import { describe, expect, it } from 'vitest';
import { toCsv } from './attendance-csv';

describe('toCsv', () => {
  it('writes a header and rows separated by new lines', () => {
    expect(
      toCsv([
        ['Name', 'Rate'],
        ['Amal', 0.5],
      ])
    ).toBe('Name,Rate\r\nAmal,0.5');
  });

  it('quotes cells holding commas, quotes or new lines, and doubles inner quotes', () => {
    expect(toCsv([['a,b', 'say "hi"', 'two\nlines']])).toBe('"a,b","say ""hi""","two\nlines"');
  });

  it('keeps Arabic text and empty cells intact', () => {
    expect(toCsv([['أمل', null, undefined, '']])).toBe('أمل,,,');
  });

  it('defuses spreadsheet formulas in text a user could have typed', () => {
    expect(toCsv([['=HYPERLINK("x")', '+1', '@a', '-b']])).toBe(
      '"\'=HYPERLINK(""x"")",\'+1,\'@a,\'-b'
    );
  });

  it('leaves negative numbers alone', () => {
    expect(toCsv([[-2]])).toBe('-2');
  });
});
