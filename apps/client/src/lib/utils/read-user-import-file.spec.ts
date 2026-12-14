import { describe, expect, it } from 'vitest';
import { utils, write } from 'xlsx';
import { parseUserXlsx } from './read-user-import-file';

const header = [
  'firstName',
  'lastName',
  'username',
  'email',
  'phone',
  'roleName',
  'password',
  'confirmPassword',
  'profile.dateOfBirth',
];

function createWorkbook(rows: unknown[][]) {
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows, { cellDates: true }), 'Users');
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([['Reference material']]), 'Notes');
  return write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

describe('XLSX user import', () => {
  it('preserves actual worksheet row numbers, phone padding, dates and optional blanks', async () => {
    const teacher = ['آلاء', 'ماضي', 'teacher_1', 'teacher@example.com'];
    const { invalidHeader, rows } = await parseUserXlsx(
      createWorkbook([
        [],
        header,
        [],
        [
          ...teacher,
          { t: 'n', v: 1_234_567_890, z: '00000000000' },
          'INSTRUCTOR',
          'Teacher123',
          'Teacher123',
          new Date(1992, 3, 6),
        ],
        [...teacher, '+201234567890', 'INSTRUCTOR', 'Teacher123', 'Teacher123'],
      ])
    );
    expect(invalidHeader).toBe(false);
    expect(rows.map(({ line, invalid }) => [line, invalid])).toEqual([
      [4, false],
      [5, false],
    ]);
    expect(rows[0].cells).toMatchObject({
      firstName: 'آلاء',
      phone: '01234567890',
      'profile.dateOfBirth': '1992-04-06',
    });
    expect(rows[1].cells).toMatchObject({ phone: '+201234567890', 'profile.dateOfBirth': '' });
  });

  it('rejects unknown headers and flags spreadsheet errors without dropping the next row', async () => {
    await expect(parseUserXlsx(createWorkbook([['teacher', 'class time']]))).resolves.toMatchObject(
      { invalidHeader: true }
    );
    const teacher = [
      'آلاء',
      'ماضي',
      'teacher_1',
      'teacher@example.com',
      '01234567890',
      'INSTRUCTOR',
      'Teacher123',
      'Teacher123',
    ];
    const { rows } = await parseUserXlsx(
      createWorkbook([header, [...teacher, { t: 'e', v: 23 }], teacher])
    );
    expect(rows.map(({ line, invalid }) => [line, invalid])).toEqual([
      [2, true],
      [3, false],
    ]);
  });
});
