import { Country, type ScheduleSlot } from '@darnozom/shared-types';
import { readCsvRecords, type SpreadsheetRecord } from '@/lib/utils/user-csv';
import { readXlsxRecords } from '@/lib/utils/read-user-import-file';

const columns = [
  'type',
  'groupKey',
  'program',
  'course',
  'level',
  'group',
  'timezone',
  'country',
  'schedule',
  'startDate',
  'endDate',
  'meetingLink',
  'startsAt',
  'endsAt',
  'email',
  'firstName',
  'lastName',
  'phone',
  'fatherEmail',
  'fatherFirstName',
  'fatherLastName',
  'fatherPhone',
  'instructorEmail',
  'instructorFirstName',
  'instructorLastName',
  'instructorPhone',
] as const;

export const groupImportTemplate = '\uFEFF' + columns.join(',') + '\r\n';

interface ImportAccount {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
}

export interface GroupImportData {
  programName: string;
  courseName: string;
  levelName: string;
  timezone: string;
  country: Country;
  schedule?: ScheduleSlot[];
  startDate?: string;
  estimatedEndDate?: string;
  meetingLink?: string;
  instructor?: ImportAccount;
  sessions: { startsAt: string; endsAt: string }[];
  students: (ImportAccount & { father?: ImportAccount })[];
}

type ImportResult =
  | { data: GroupImportData[] }
  | {
      error: 'header' | 'empty' | 'row' | 'groupDuplicate' | 'groupMissing' | 'sessions' | 'limit';
      line?: number;
    };

interface GroupRows {
  firstLine: number;
  group?: Omit<GroupImportData, 'sessions' | 'students'>;
  sessions: GroupImportData['sessions'];
  students: GroupImportData['students'];
}

/** A group has no name: the import lists it by program, level and course. */
export function importGroupTitle(
  group: Pick<GroupImportData, 'programName' | 'levelName' | 'courseName'>
) {
  return [group.programName, group.levelName, group.courseName].filter(Boolean).join(' · ');
}

export function parseGroupImport([header, ...rows]: SpreadsheetRecord[]): ImportResult {
  const headers = Array.from(header?.fields ?? [], (field) => field?.trim().toLowerCase() ?? '');
  if (
    !header ||
    header.invalid ||
    !headers.includes('type') ||
    new Set(headers).size !== headers.length ||
    headers.some((field) => !columns.some((column) => column.toLowerCase() === field))
  )
    return { error: 'header' };

  if (rows.length === 0) return { error: 'empty' };
  const keyColumn = headers.indexOf('groupkey');
  const keyed = rows.some((row) => row.fields[keyColumn]?.trim());
  const groups = new Map<string, GroupRows>();
  if (rows.length > 2400) return { error: 'limit' };
  for (const row of rows) {
    const get = (column: (typeof columns)[number]) =>
      row.fields[headers.indexOf(column.toLowerCase())]?.trim() ?? '';
    // eslint-disable-next-line unicorn/consistent-function-scoping -- closes over the per-row `get` helper
    const optional = (column: (typeof columns)[number]) => get(column) || undefined;
    if (row.invalid || row.fields.length > headers.length) return { error: 'row', line: row.line };
    const key = get('groupKey');
    if (keyed && !key) return { error: 'row', line: row.line };
    let entry = groups.get(key);
    if (!entry) {
      entry = { firstLine: row.line, sessions: [], students: [] };
      groups.set(key, entry);
    }
    switch (get('type').toLowerCase()) {
      case 'group': {
        if (entry.group) return { error: 'groupDuplicate', line: row.line };
        const [programName, courseName, levelName, timezone] = [
          get('program'),
          get('course'),
          get('level'),
          get('timezone'),
        ];
        const country = Object.values(Country).find(
          (value) => value.toLowerCase() === get('country').toLowerCase()
        );
        if (![programName, courseName, levelName, timezone].every(Boolean) || !country)
          return { error: 'row', line: row.line };
        let schedule: unknown;
        const weekly = get('schedule');
        try {
          schedule = weekly ? JSON.parse(weekly) : undefined;
        } catch {
          return { error: 'row', line: row.line };
        }
        if (
          schedule !== undefined &&
          (!Array.isArray(schedule) ||
            schedule.length === 0 ||
            schedule.some(
              (slot) =>
                !slot ||
                typeof slot !== 'object' ||
                !Number.isInteger(slot.dayOfWeek) ||
                typeof slot.startTime !== 'string' ||
                !Number.isInteger(slot.durationMinutes)
            ))
        )
          return { error: 'row', line: row.line };
        const instructorEmail = get('instructorEmail');
        const instructorDetails = [
          'instructorFirstName',
          'instructorLastName',
          'instructorPhone',
        ] as const;
        if (!instructorEmail && instructorDetails.some(get))
          return { error: 'row', line: row.line };
        entry.group = {
          programName,
          courseName,
          levelName,
          timezone,
          country,
          schedule,
          startDate: optional('startDate'),
          estimatedEndDate: optional('endDate'),
          meetingLink: optional('meetingLink'),
          ...(instructorEmail
            ? {
                instructor: {
                  email: instructorEmail,
                  firstName: optional('instructorFirstName'),
                  lastName: optional('instructorLastName'),
                  phone: optional('instructorPhone'),
                },
              }
            : {}),
        };
        break;
      }
      case 'session': {
        const startsAt = get('startsAt');
        const endsAt = get('endsAt');
        if (!startsAt || !endsAt) return { error: 'row', line: row.line };
        entry.sessions.push({ startsAt, endsAt });
        break;
      }
      case 'student': {
        const email = get('email');
        const fatherEmail = get('fatherEmail');
        if (!email) return { error: 'row', line: row.line };
        entry.students.push({
          email,
          firstName: optional('firstName'),
          lastName: optional('lastName'),
          phone: optional('phone'),
          father: fatherEmail
            ? {
                email: fatherEmail,
                firstName: optional('fatherFirstName'),
                lastName: optional('fatherLastName'),
                phone: optional('fatherPhone'),
              }
            : undefined,
        });
        break;
      }
      default: {
        return { error: 'row', line: row.line };
      }
    }
  }
  if (groups.size > 100) return { error: 'limit' };
  const data: GroupImportData[] = [];
  let totalSessions = 0;
  let totalStudents = 0;
  for (const { group, sessions, students, firstLine } of groups.values()) {
    if (!group) return { error: 'groupMissing', line: firstLine };
    if (sessions.length === 0 && !group.schedule?.length)
      return { error: 'sessions', line: firstLine };
    if (sessions.length > 500 || students.length > 100) return { error: 'limit' };
    totalSessions += sessions.length;
    totalStudents += students.length;
    data.push({ ...group, sessions, students });
  }
  if (totalSessions > 2000 || totalStudents > 300) return { error: 'limit' };
  return { data };
}

export async function readGroupImportFile(file: File) {
  if (/\.xlsx$/i.test(file.name)) {
    return parseGroupImport(await readXlsxRecords(await file.arrayBuffer()));
  }
  const input = (await file.text()).replace(/^\uFEFF/, '');
  const directive = /^sep=([,;\t])(?:\r\n|\r|\n)/i.exec(input);
  if (directive) {
    const records = readCsvRecords(input.slice(directive[0].length), directive[1]);
    return parseGroupImport(records.map((record) => ({ ...record, line: record.line + 1 })));
  }
  const header = input.split(/[\r\n]/, 1)[0];
  const delimiter = header.includes(',')
    ? ','
    : header.includes(';')
      ? ';'
      : header.includes('\t')
        ? '\t'
        : ',';
  return parseGroupImport(readCsvRecords(input, delimiter));
}
