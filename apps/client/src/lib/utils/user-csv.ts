import { Country, Roles, UserStatus, type AvailabilitySlot } from '@darnozom/shared-types';

export const userCsvGroups = {
  basic: [
    'firstName',
    'lastName',
    'username',
    'email',
    'phone',
    'roleName',
    'status',
    'country',
    'parentUserId',
    'childUsersIds',
    'categoriesIds',
    'ageRangesIds',
  ],
  profile: [
    'profile.bio',
    'profile.shortBio',
    'profile.avatar',
    'profile.dateOfBirth',
    'profile.address.street',
    'profile.address.city',
    'profile.address.state',
    'profile.address.zipCode',
    'profile.socialLinks.linkedin',
    'profile.socialLinks.twitter',
    'profile.socialLinks.instagram',
    'profile.socialLinks.facebook',
    'profile.socialLinks.youtube',
    'profile.socialLinks.tiktok',
    'profile.socialLinks.website',
    'profile.socialLinks.other',
  ],
  security: ['password', 'confirmPassword'],
  preferences: ['preferences.language', 'preferences.emailNotifications', 'preferences.darkMode'],
  availability: ['availability.timezone', 'availability.slots'],
} as const;

export const userCsvColumns = Object.values(userCsvGroups).flat();
type UserCsvColumn = (typeof userCsvColumns)[number];
type CsvCells = Partial<Record<UserCsvColumn, string>>;
interface CsvRow {
  line: number;
  cells: CsvCells;
  invalid: boolean;
}
export interface SpreadsheetRecord {
  line: number;
  fields: string[];
  invalid: boolean;
}

export interface CsvAvailability {
  timezone: string;
  slots: AvailabilitySlot[];
}
export interface CsvDefaults {
  country: Country;
  status: UserStatus;
  language: string;
  emailNotifications: boolean;
  darkMode: boolean;
  availabilityTimezone: string;
  availability?: CsvAvailability;
}

export const userCsvDefaults: CsvDefaults = {
  country: Country.Egypt,
  status: UserStatus.ACTIVE,
  language: 'en',
  emailNotifications: true,
  darkMode: false,
  availabilityTimezone: 'Africa/Cairo',
};

const requiredColumns: UserCsvColumn[] = [
  'firstName',
  'lastName',
  'username',
  'email',
  'phone',
  'roleName',
  'password',
  'confirmPassword',
];
const columnSet = new Set<string>(userCsvColumns);
const dangerousCell = /^[\t\r\n]|^\s*[=+@\-＝＋＠－]/u;

function decodeCell(value: string) {
  return value.startsWith("'") && (value.startsWith("''") || dangerousCell.test(value.slice(1)))
    ? value.slice(1)
    : value;
}

/** Reads CSV records, keeping their original starting line for import feedback. */
export function readCsvRecords(source: string, delimiter = ','): SpreadsheetRecord[] {
  const input = source.replace(/^\uFEFF/, '').replaceAll(/\r\n?/g, '\n');
  const records: SpreadsheetRecord[] = [];
  let fields: string[] = [];
  let value = '';
  let state: 'start' | 'plain' | 'quoted' | 'closed' = 'start';
  let invalid = false;
  let line = 1;
  let startLine = 1;

  function endField() {
    fields.push(value);
    value = '';
    state = 'start';
  }

  function endRecord() {
    endField();
    if (invalid || fields.some((field) => field.trim()))
      records.push({ line: startLine, fields, invalid });
    fields = [];
    invalid = false;
  }

  for (const char of input) {
    if (state === 'quoted') {
      if (char === '"') state = 'closed';
      else value += char;
    } else if (char === '\n') {
      endRecord();
      startLine = line + 1;
    } else if (char === delimiter) {
      endField();
    } else if (char === '"' && state === 'closed') {
      value += '"';
      state = 'quoted';
    } else if (char === '"' && state === 'start') {
      state = 'quoted';
    } else {
      if (char === '"' || state === 'closed') invalid = true;
      value += char;
      state = 'plain';
    }
    if (char === '\n') line++;
  }
  if (state === 'quoted') invalid = true;
  endRecord();

  return records;
}

export function parseUserCsv(source: string) {
  return parseUserImportRecords(readCsvRecords(source));
}

/** Both formats use the same allowlisted headers and row representation. */
export function parseUserImportRecords(
  [header, ...records]: SpreadsheetRecord[],
  format: 'csv' | 'xlsx' = 'csv'
) {
  const columns = Array.from(header?.fields ?? [], (field) => field?.trim() ?? '');
  if (
    !header ||
    header.invalid ||
    columns.some((column) => !columnSet.has(column)) ||
    new Set(columns).size !== columns.length ||
    requiredColumns.some((column) => !columns.includes(column))
  ) {
    return { rows: [], invalidHeader: true };
  }
  const rows: CsvRow[] = records.map((record) => ({
    line: record.line,
    invalid:
      record.invalid ||
      (format === 'csv'
        ? record.fields.length !== columns.length
        : record.fields.length > columns.length),
    cells: Object.fromEntries(
      columns.map((column, index) => {
        const value = record.fields[index] ?? '';
        return [
          column,
          format === 'xlsx' || column === 'password' || column === 'confirmPassword'
            ? value
            : decodeCell(value),
        ];
      })
    ),
  }));
  return { rows, invalidHeader: false };
}

function readArray(value: string) {
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) throw new Error('Expected a JSON array');
  return parsed as unknown[];
}

export function getCsvUser(cells: CsvCells, defaults: CsvDefaults) {
  const user: Record<string, unknown> = {
    country: defaults.country,
    status: defaults.status,
    preferences: {
      language: defaults.language,
      emailNotifications: defaults.emailNotifications,
      darkMode: defaults.darkMode,
    },
  };
  for (const column of userCsvColumns) {
    if (column.startsWith('availability.')) continue;
    const raw = cells[column];
    if (!raw?.trim()) continue;
    const value =
      column === 'password' ||
      column === 'confirmPassword' ||
      column === 'profile.bio' ||
      column === 'profile.shortBio'
        ? raw
        : raw.trim();
    const path = column.split('.');
    const key = path.pop()!;
    let target = user;
    for (const part of path) {
      target[part] ??= {};
      target = target[part] as Record<string, unknown>;
    }
    try {
      if (key.endsWith('Ids')) {
        target[key] = readArray(value);
      } else if (key === 'emailNotifications' || key === 'darkMode') {
        if (!/^(true|false)$/i.test(value)) throw new Error('Expected true or false');
        target[key] = value.toLowerCase() === 'true';
      } else {
        target[key] = value;
      }
    } catch {
      return { invalidColumn: column };
    }
  }

  const slots = cells['availability.slots']?.trim();
  const timezone = cells['availability.timezone']?.trim();
  const fallback = user.roleName === Roles.INSTRUCTOR ? defaults.availability : undefined;
  try {
    const availability =
      slots || timezone || fallback
        ? {
            timezone: timezone || fallback?.timezone || defaults.availabilityTimezone,
            slots: slots ? (readArray(slots) as AvailabilitySlot[]) : (fallback?.slots ?? []),
          }
        : undefined;
    return { user, availability };
  } catch {
    return { invalidColumn: 'availability.slots' };
  }
}

function csvCell(value: unknown) {
  if (value == null) return '';
  const text = Array.isArray(value) ? JSON.stringify(value) : String(value);
  const safe = text.startsWith("'") || dangerousCell.test(text) ? "'" + text : text;
  return /[",\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}

export const userCsvHeader = userCsvColumns.join(',') + '\r\n';

export function encodeUserCsvRow(user: Record<string, unknown>) {
  return (
    userCsvColumns
      .map((column) => {
        if (column === 'password' || column === 'confirmPassword') return '';
        let value: unknown = user;
        for (const key of column.split('.')) {
          value =
            value && typeof value === 'object'
              ? (value as Record<string, unknown>)[key]
              : undefined;
        }
        return csvCell(
          column === 'profile.dateOfBirth' && typeof value === 'string'
            ? value.split('T')[0]
            : value
        );
      })
      .join(',') + '\r\n'
  );
}
