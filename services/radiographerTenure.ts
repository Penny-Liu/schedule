import type { Worksheet } from 'exceljs';

/** Completed calendar months; an end-of-month anniversary uses that month's last day. */
export function tenureMonthsOnDate(hireDate: string | undefined, referenceDate: string): number | null {
  const parse = (s: string | undefined) => {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const d = new Date(`${s}T00:00:00Z`);
    return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
  };
  const hire = parse(hireDate), end = parse(referenceDate);
  if (!hire || !end || hire > end) return null;
  let months = (end.getUTCFullYear() - hire.getUTCFullYear()) * 12 + end.getUTCMonth() - hire.getUTCMonth();
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  if (end.getUTCDate() < Math.min(hire.getUTCDate(), lastDay)) months--;
  return months;
}

export function formatTenureOnDate(hireDate: string | undefined, referenceDate: string): string {
  const months = tenureMonthsOnDate(hireDate, referenceDate);
  return months === null ? '' : `${(months / 12).toFixed(1)}年`;
}

/** Whole completed years descending, then workload descending; unknown tenure last. */
export function compareTenureWorkload(aMonths: number | null, bMonths: number | null, aPoints: number, bPoints: number): number {
  if (aMonths === null && bMonths !== null) return 1;
  if (bMonths === null && aMonths !== null) return -1;
  const years = Math.floor((bMonths ?? 0) / 12) - Math.floor((aMonths ?? 0) / 12);
  return years || bPoints - aPoints;
}

/** Insert before the current name column, explicitly rebuilding merges because ExcelJS splice does not move merges reliably. */
export function addMonthlyReportColumn(sheet: Worksheet, column: number, header: string, forName: (name: string) => string): void {
  const merges = (sheet.model.merges || []).map(range => {
    const cell = sheet.getCell(range.split(':')[0]);
    const model = cell.master;
    return { range, value: model.value };
  });
  const values = Array.from({ length: sheet.rowCount }, (_, i) => {
    const row = sheet.getRow(i + 1);
    return row.getCell(1).value === '年紀' ? header : forName(String(row.getCell(column).value ?? ''));
  });
  merges.forEach(({ range }) => sheet.unMergeCells(range));
  sheet.spliceColumns(column, 0, values);
  const colNumber = (label: string) => [...label].reduce((v, c) => v * 26 + c.charCodeAt(0) - 64, 0);
  const decode = (s: string) => {
    const [, col, row] = /^([A-Z]+)(\d+)$/.exec(s)!;
    return { col: colNumber(col), row: Number(row) };
  };
  merges.forEach(({ range, value }) => {
    const [a, b = a] = range.split(':').map(decode);
    const from = a.col >= column ? a.col + 1 : a.col;
    const to = b.col >= column ? b.col + 1 : b.col;
    sheet.mergeCells(a.row, from, b.row, to);
    sheet.getCell(a.row, from).value = value;
    // The age heading spans two rows in the detailed report.
    if (a.col === 1 && b.col === 1 && value === '年紀') sheet.mergeCells(a.row, column, b.row, column);
  });
  sheet.eachRow(row => {
    row.getCell(column).style = structuredClone(row.getCell(1).style);
  });
  sheet.getColumn(column).width = 15;
}

export function addTenureColumn(sheet: Worksheet, forName: (name: string) => string): void {
  addMonthlyReportColumn(sheet, 2, '年資', forName);
}
