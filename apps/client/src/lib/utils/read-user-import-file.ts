import type { CellObject } from 'xlsx';
import { format } from 'date-fns';
import { parseUserCsv, parseUserImportRecords, type SpreadsheetRecord } from './user-csv';

function cellText(cell: CellObject) {
  const value = cell.v;
  if (value instanceof Date) return format(value, 'yyyy-MM-dd');
  if (typeof value === 'number' && cell.w && /^\+?\d+$/.test(cell.w)) {
    return cell.w;
  }
  return value == null ? '' : String(value);
}

/** Reads populated cells from the first worksheet and keeps Excel's original row numbers. */
export async function readXlsxRecords(bytes: ArrayBuffer): Promise<SpreadsheetRecord[]> {
  const { read, utils } = await import('xlsx');
  const workbook = read(bytes, { type: 'array', sheets: 0, cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = new Map<number, { line: number; fields: string[]; invalid: boolean }>();

  for (const [address, cell] of Object.entries(sheet ?? {})) {
    if (!/^[A-Z]+[1-9]\d*$/.test(address)) continue;
    const { r, c } = utils.decode_cell(address);
    const invalid = cell.t === 'e' || (cell.f != null && cell.v == null);
    const value = invalid ? '' : cellText(cell);
    if (!value.trim() && !invalid) continue;

    const row = rows.get(r) ?? { line: r + 1, fields: [], invalid: false };
    row.fields[c] = value;
    row.invalid ||= invalid;
    rows.set(r, row);
  }

  return [...rows.values()].toSorted((a, b) => a.line - b.line);
}

export async function parseUserXlsx(bytes: ArrayBuffer) {
  return parseUserImportRecords(await readXlsxRecords(bytes), 'xlsx');
}

export function readUserImportFile(file: File) {
  return /\.xlsx$/i.test(file.name)
    ? file.arrayBuffer().then(parseUserXlsx)
    : file.text().then(parseUserCsv);
}
