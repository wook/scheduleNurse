import { MonthSchedule, ShiftCode, SheetLayout, SummaryRows, TotalCols } from '../types/schedule.js';

type CellMatrix = (string | number)[][];

export function findTotalCols(matrix: CellMatrix, headerRow: number): TotalCols | undefined {
  const row = matrix[headerRow] ?? [];
  let d = -1;
  let e = -1;
  let n = -1;
  let off = -1;

  for (let c = 0; c < row.length; c++) {
    const v = String(row[c] ?? '').trim().toUpperCase();
    if (v === 'D') d = c;
    else if (v === 'E') e = c;
    else if (v === 'N') n = c;
    else if (v === 'OFF' || v === 'OF') off = c;
  }

  if (d >= 0 && e >= 0 && n >= 0 && off >= 0) {
    return { d, e, n, off };
  }

  const dayCols: number[] = [];
  for (let c = 0; c < row.length; c++) {
    const num = Number(String(row[c]).replace(/[^\d]/g, ''));
    if (num >= 1 && num <= 31) dayCols.push(c);
  }
  if (dayCols.length === 0) return undefined;

  const last = Math.max(...dayCols);
  return { d: last + 1, e: last + 2, n: last + 3, off: last + 4 };
}

export function findSummaryRows(
  matrix: CellMatrix,
  nameCol: number,
  dataEndRow: number,
  offCountRow: number
): SummaryRows | undefined {
  const result: Partial<SummaryRows> = {};

  for (let r = dataEndRow; r < Math.min(dataEndRow + 12, offCountRow); r++) {
    const label = String(matrix[r]?.[nameCol] ?? '').trim();
    if (/^RN\s*M\s*$/i.test(label)) result.m = r;
    else if (/^RN\s*Day\s*$/i.test(label)) result.day = r;
    else if (/^RN\s*Evening\s*$/i.test(label)) result.evening = r;
    else if (/^RN\s*Night\s*$/i.test(label)) result.night = r;
  }

  if (
    result.m !== undefined &&
    result.day !== undefined &&
    result.evening !== undefined &&
    result.night !== undefined
  ) {
    return result as SummaryRows;
  }
  return undefined;
}

function effectiveShift(month: MonthSchedule, day: number, name: string): ShiftCode {
  const shift = month.shifts[day]?.[name] ?? '';
  if (shift) return shift;
  const input = month.inputs[day]?.[name];
  if (input === 'W' || input === 'WO') return 'Off';
  if (input === 'WD') return 'D';
  if (input === 'WE') return 'E';
  return '';
}

function countMonthly(memberName: string, month: MonthSchedule, code: ShiftCode): number {
  let count = 0;
  for (let day = 1; day <= month.daysInMonth; day++) {
    if (effectiveShift(month, day, memberName) === code) count++;
  }
  return count;
}

export function writeSheetSummaries(matrix: CellMatrix, month: MonthSchedule, layout: SheetLayout) {
  const { summaryRows, totalCols, dayCols } = layout;
  if (!summaryRows || !totalCols) return;

  for (let day = 1; day <= month.daysInMonth; day++) {
    const col = dayCols[day];
    if (col === undefined) continue;

    let mCount = 0;
    let dCount = 0;
    let eCount = 0;
    let nCount = 0;

    for (const member of month.members) {
      const shift = effectiveShift(month, day, member.name);
      if (shift === 'M') mCount++;
      else if (shift === 'D') dCount++;
      else if (shift === 'E') eCount++;
      else if (shift === 'N') nCount++;
    }

    const setCell = (row: number, value: number) => {
      if (!matrix[row]) matrix[row] = [];
      matrix[row]![col] = value;
    };

    setCell(summaryRows.m, mCount);
    setCell(summaryRows.day, dCount);
    setCell(summaryRows.evening, eCount);
    setCell(summaryRows.night, nCount);
  }

  for (const member of month.members) {
    const row = member.rowIndex;
    if (!matrix[row]) matrix[row] = [];

    matrix[row]![totalCols.d] = countMonthly(member.name, month, 'D');
    matrix[row]![totalCols.e] = countMonthly(member.name, month, 'E');
    matrix[row]![totalCols.n] = countMonthly(member.name, month, 'N');
    matrix[row]![totalCols.off] = countMonthly(member.name, month, 'Off');
  }
}
