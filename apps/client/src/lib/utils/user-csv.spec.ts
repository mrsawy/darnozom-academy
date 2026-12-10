import { describe, expect, it } from 'vitest';
import { Roles } from '@darnozom/shared-types';
import {
  encodeUserCsvRow,
  getCsvUser,
  parseUserCsv,
  userCsvDefaults,
  userCsvHeader,
} from './user-csv';

const required = 'firstName,lastName,username,email,phone,roleName,password,confirmPassword';
const instructor =
  'Nadia,Hassan,nadia,nadia@example.com,+201234567890,INSTRUCTOR,TestPass123,TestPass123';

describe('organization user CSV', () => {
  it('keeps multiline fields and identifies the original line of a malformed row', () => {
    const input =
      '\uFEFF' +
      required +
      ',profile.bio\r\n' +
      instructor +
      ',"First line, with ""quotes""\r\nSecond line"\r\n' +
      instructor +
      '\r\n' +
      instructor +
      ',Valid biography';
    const { invalidHeader, rows } = parseUserCsv(input);
    expect(invalidHeader).toBe(false);
    expect(rows.map(({ line, invalid }) => [line, invalid])).toEqual([
      [2, false],
      [4, true],
      [5, false],
    ]);
    expect(rows[0].cells['profile.bio']).toBe('First line, with "quotes"\nSecond line');
  });

  it('uses instructor defaults and lets explicit CSV values override them', () => {
    const availability = {
      timezone: 'Africa/Cairo',
      slots: [{ dayOfWeek: 1, startTime: '09:00', endTime: '12:00' }],
    };
    const defaults = { ...userCsvDefaults, availability };
    expect(getCsvUser({ roleName: Roles.INSTRUCTOR }, defaults).availability).toEqual(availability);
    const custom = getCsvUser(
      {
        roleName: Roles.INSTRUCTOR,
        'availability.timezone': 'UTC',
        'availability.slots': '[]',
        'preferences.emailNotifications': 'false',
      },
      defaults
    );
    expect(custom.availability).toEqual({ timezone: 'UTC', slots: [] });
    expect(custom.user?.preferences).toMatchObject({ emailNotifications: false });
    expect(getCsvUser({ roleName: Roles.STUDENT }, defaults).availability).toBeUndefined();
  });

  it('leaves credentials blank and round-trips escaped spreadsheet-formula cells', () => {
    const encoded = encodeUserCsvRow({
      firstName: '=1+1',
      phone: '+201234567890',
      password: 'secret-hash',
      confirmPassword: 'secret-hash',
      profile: { address: { street: 'Road, Apt 2' } },
    });
    expect(encoded).not.toContain('secret-hash');
    expect(encoded).toContain("'=1+1");
    expect(parseUserCsv(userCsvHeader + encoded).rows[0].cells).toMatchObject({
      firstName: '=1+1',
      phone: '+201234567890',
      password: '',
      confirmPassword: '',
      'profile.address.street': 'Road, Apt 2',
    });
  });
});
