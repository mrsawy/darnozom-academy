import { describe, expect, it } from 'vitest';
import { readCsvRecords } from '@/lib/utils/user-csv';
import { parseGroupImport, readGroupImportFile } from './group-import-file';

describe('academic group file format', () => {
  it('reads a recurring timetable without dated sessions', () => {
    const schedule = [{ dayOfWeek: 6, startTime: '09:30', durationMinutes: 60 }];
    const escapedSchedule = JSON.stringify(schedule).replaceAll('"', '""');
    const input = [
      'type,groupKey,program,course,level,group,country,timezone,schedule',
      `group,g1,Academy,Reading,Beginner,Group A,Egypt,Africa/Cairo,"${escapedSchedule}"`,
    ].join('\n');
    expect(parseGroupImport(readCsvRecords(input))).toMatchObject({
      data: [{ name: 'Group A', schedule, sessions: [] }],
    });
  });

  it('reads group, explicit sessions and family records from one CSV', () => {
    const input = [
      'type,program,course,level,group,country,timezone,startsAt,endsAt,email,firstName,lastName,phone,fatherEmail,fatherFirstName,fatherLastName,fatherPhone',
      'group,Academy,Reading,Beginner,Group A,Egypt,Africa/Cairo',
      'session,,,,,,,2026-12-20T17:00:00+02:00,2026-12-20T18:00:00+02:00',
      'student,,,,,,,,,student@example.com,Sam,Student,+12025550100,father@example.com,Fadi,Student,+12025550101',
    ].join('\r\n');
    expect(parseGroupImport(readCsvRecords(input))).toMatchObject({
      data: [
        {
          programName: 'Academy',
          name: 'Group A',
          sessions: [
            { startsAt: '2026-12-20T17:00:00+02:00', endsAt: '2026-12-20T18:00:00+02:00' },
          ],
          students: [
            {
              email: 'student@example.com',
              father: { email: 'father@example.com', phone: '+12025550101' },
            },
          ],
        },
      ],
    });
  });

  it('routes interleaved rows to their group and rejects a key without a group row', () => {
    const input = [
      'type,groupKey,program,course,level,group,country,timezone,startsAt,endsAt,email',
      'group,g1,Academy,Reading,Beginner,Group A,Egypt,Africa/Cairo',
      'session,g2,,,,,,,2026-12-20T10:00:00+02:00,2026-12-20T11:00:00+02:00',
      'student,g1,,,,,,,,,student@example.com',
      'group,g2,Academy,Reading,Beginner,Group B,Egypt,Africa/Cairo',
      'session,g1,,,,,,,2026-12-20T17:00:00+02:00,2026-12-20T18:00:00+02:00',
    ];
    expect(parseGroupImport(readCsvRecords(input.join('\n')))).toMatchObject({
      data: [
        {
          name: 'Group A',
          sessions: [{ startsAt: '2026-12-20T17:00:00+02:00' }],
          students: [{ email: 'student@example.com' }],
        },
        { name: 'Group B', sessions: [{ startsAt: '2026-12-20T10:00:00+02:00' }], students: [] },
      ],
    });
    expect(
      parseGroupImport(readCsvRecords(input.filter((_, index) => index !== 4).join('\n')))
    ).toEqual({
      error: 'groupMissing',
      line: 3,
    });
  });

  it('distinguishes a header-only template from repeated group keys', () => {
    const header = 'type,groupKey,program,course,level,group,country,timezone';
    expect(parseGroupImport(readCsvRecords(header))).toEqual({ error: 'empty' });
    const row = 'group,g1,Academy,Reading,Beginner,Group A,Egypt,Africa/Cairo';
    expect(parseGroupImport(readCsvRecords([header, row, row].join('\n')))).toEqual({
      error: 'groupDuplicate',
      line: 3,
    });
  });

  it('accepts semicolon-separated Excel exports and optional weekly dates', async () => {
    const schedule = '"[{""dayOfWeek"":6,""startTime"":""09:30"",""durationMinutes"":60}]"';
    const text = [
      'sep=;',
      'type;groupKey;program;course;level;group;country;timezone;schedule;startDate;endDate',
      `group;g1;Academy;Reading;Beginner;Group A;Egypt;Africa/Cairo;${schedule};2026-12-12;2026-12-19`,
    ].join('\r\n');
    const file = { name: 'timetable.csv', text: async () => text } as File;
    expect(await readGroupImportFile(file)).toMatchObject({
      data: [
        { name: 'Group A', startDate: '2026-12-12', estimatedEndDate: '2026-12-19', sessions: [] },
      ],
    });
  });

  it('reports the original row number for an invalid schedule', () => {
    expect(
      parseGroupImport(
        readCsvRecords(
          'type,program,course,level,group,country,timezone,schedule\n\ngroup,Academy,Reading,Beginner,Group A,Egypt,Africa/Cairo,invalid'
        )
      )
    ).toEqual({ error: 'row', line: 3 });
  });
});
