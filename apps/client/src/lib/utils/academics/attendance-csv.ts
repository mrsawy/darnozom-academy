export type CsvCell = string | number | null | undefined;

/** A user-typed name or note starting with = + - @ would run as a formula in Excel; a leading apostrophe makes it plain text. */
function cellText(cell: CsvCell): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'number') return String(cell);
  return /^[=+\-@]/.test(cell) ? `'${cell}` : cell;
}

function escapeCell(cell: CsvCell): string {
  const text = cellText(cell);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: CsvCell[][]): string {
  return rows.map((row) => row.map((cell) => escapeCell(cell)).join(',')).join('\r\n');
}

/** Saves the rows as a file. The byte-order mark makes Excel read Arabic names correctly. */
export function downloadCsv(filename: string, rows: CsvCell[][]): void {
  const blob = new Blob(['\uFEFF', toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
