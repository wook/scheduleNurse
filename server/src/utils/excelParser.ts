import * as XLSX from 'xlsx';
import {
  MonthSchedule,
  ShiftCode,
  SheetLayout,
  StaffMember,
  TeamCode,
  WorkbookSchedule,
} from '../types/schedule.js';
import { findSummaryRows, findTotalCols, writeSheetSummaries } from './excelSummary.js';

type CellMatrix = (string | number)[][];

const MIN_DAY_COLUMNS = 15;

function normalizeSheetName(name: string): string {
  return name
    .replace(/[\u00A0\u2007\u202F\u200B-\u200D\uFEFF]/g, ' ')
    .trim()
    .replace(/[\uFF10-\uFF19]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xff10 + 0x30))
    .replace(/\s+/g, '');
}

function isExcludedSheetName(sheetName: string): boolean {
  const raw = sheetName.trim();
  return /연차|잔여|지침/i.test(raw) || /\(\d+\)\s*$/.test(raw);
}

function looksLikeStaffName(nameRaw: string): boolean {
  const n = cleanStaffName(nameRaw);
  if (!n || isMetaName(n)) return false;
  if (isHeadNurseRow('', n)) return true;
  if (/^RN\s+/i.test(n) || /\bRN\b/i.test(n)) return true;
  if (/^[가-힣]{2,5}$/.test(n)) return true;
  if (/^[A-Za-z가-힣][A-Za-z가-힣.\s]{1,}$/.test(n) && !/^RN\s*(M|Day|Evening|Night)/i.test(n)) {
    return true;
  }
  return false;
}

function pickNameFromRow(row: (string | number)[], layout: LayoutResult): string {
  for (const c of [layout.nameCol, 1, 0, 2, 3]) {
    const nameRaw = String(row[c] ?? '').trim();
    if (looksLikeStaffName(nameRaw)) return nameRaw;
  }
  return '';
}

function isPreferenceInput(code: ShiftCode): boolean {
  return code === 'W' || code === 'WO' || code === 'WD' || code === 'WE';
}

function normalizeShift(raw: unknown): ShiftCode {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const u = s.toUpperCase();
  if (u === 'WO' || u === 'W-O' || u === 'W OFF') return 'WO';
  if (u === 'WD' || u === 'W-D' || u === 'W DAY') return 'WD';
  if (u === 'WE' || u === 'W-E' || u === 'W EVE' || u === 'W EVENING') return 'WE';
  if (u === 'W') return 'W';
  if (u === 'M') return 'M';
  if (u === 'D' || u === 'DAY') return 'D';
  if (u === 'E' || u === 'EVENING' || u === 'EVE') return 'E';
  if (u === 'N' || u === 'NIGHT') return 'N';
  if (u === 'OFF' || u === 'OF' || u === 'O' || u === '휴무') return 'Off';
  if (u === 'V' || u === '연차') return 'Off';
  return '';
}

export function parseMonthFromSheetName(sheetName: string): { month: number; working: boolean } | null {
  if (isExcludedSheetName(sheetName)) return null;

  const raw = sheetName.replace(/[\u00A0\u2007\u202F]/g, ' ').trim();
  const name = normalizeSheetName(sheetName);
  const working = /working/i.test(raw) || /working/i.test(name);

  const monthMatch =
    name.match(/(\d{1,2})[월月]/) ??
    raw.match(/(\d{1,2})\s*[월月]/) ??
    (working ? name.match(/(\d{1,2})/) : null);
  if (!monthMatch) return null;

  const month = Number(monthMatch[1]);
  if (month < 1 || month > 12) return null;

  return { month, working };
}

function buildSheetMetas(sheetNames: string[]): SheetMeta[] {
  const metas: SheetMeta[] = [];
  for (const sheetName of sheetNames) {
    if (isExcludedSheetName(sheetName)) continue;

    let meta = parseMonthFromSheetName(sheetName);
    if (!meta && /working/i.test(sheetName)) {
      const cleaned = normalizeSheetName(sheetName);
      const num = cleaned.match(/(\d{1,2})/);
      if (num) {
        const month = Number(num[1]);
        if (month >= 1 && month <= 12) meta = { month, working: true };
      }
    }
    if (meta) metas.push({ sheetName, meta });
  }
  return metas;
}

function sheetToMatrix(sheet: XLSX.WorkSheet): CellMatrix {
  const fromJson = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: true,
  });
  if (fromJson.length > 0) return fromJson;

  const ref = sheet['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const matrix: CellMatrix = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: (string | number)[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr];
      row.push(cell?.v ?? '');
    }
    matrix.push(row);
  }
  return matrix;
}

function matrixLooksLikeSchedule(matrix: CellMatrix): boolean {
  for (let r = 0; r < Math.min(matrix.length, 45); r++) {
    const row = matrix[r] ?? [];
    const joined = row.map((c) => String(c)).join(' ');
    if (/성명/.test(joined)) return true;
    if (/^Head$/i.test(String(row[0] ?? '').trim())) return true;
    if (/^RN\s+/i.test(String(row[1] ?? '').trim())) return true;
  }
  return false;
}

function parseDayFromCell(cell: unknown): number | null {
  if (cell === null || cell === undefined || cell === '') return null;
  if (typeof cell === 'number' && Number.isInteger(cell) && cell >= 1 && cell <= 31) return cell;
  const s = String(cell).trim();
  if (!s) return null;
  const dayMatch = s.match(/^(\d{1,2})\s*일?/);
  if (dayMatch) {
    const d = Number(dayMatch[1]);
    if (d >= 1 && d <= 31) return d;
  }
  if (/^\d{1,2}$/.test(s)) {
    const d = Number(s);
    if (d >= 1 && d <= 31) return d;
  }
  return null;
}

const SHIFT_HEADER_LABELS = new Set(['D', 'E', 'N', 'M', 'OFF', 'OF', 'O', 'W']);

function findDayColumnsInRow(row: (string | number)[]): Record<number, number> {
  const found: Record<number, number> = {};
  for (let c = 0; c < row.length; c++) {
    const label = String(row[c] ?? '').trim().toUpperCase();
    if (SHIFT_HEADER_LABELS.has(label)) continue;
    const day = parseDayFromCell(row[c]);
    if (day !== null) found[day] = c;
  }
  return found;
}

function isMetaName(name: string): boolean {
  const n = name.trim();
  if (!n || n === '성명') return true;
  if (/^RN\s*(M|Day|Evening|Night)\s*$/i.test(n)) return true;
  if (/off\s*count/i.test(n)) return true;
  return false;
}

function cleanStaffName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function isHeadNurseRow(teamLabel: string, name: string): boolean {
  const t = teamLabel.trim().toLowerCase();
  const n = name.trim();
  return t === 'head' || /^HN\b/i.test(n) || n.includes('수간호사');
}

function parseTeamLabel(cell: unknown): TeamCode | null {
  const t = String(cell ?? '').trim().toUpperCase();
  if (t === 'HEAD') return 'HN';
  if (t === 'A' || t === 'A팀') return 'A';
  if (t === 'B' || t === 'B팀') return 'B';
  if (t === 'C' || t === 'C팀') return 'C';
  return null;
}

interface LayoutResult extends SheetLayout {
  dataEndRow: number;
}

function buildDefaultLayout(matrix: CellMatrix, sheetName: string, month: number): LayoutResult {
  const year = new Date().getFullYear();
  const daysInMonth = new Date(year, month, 0).getDate();
  const dayCols: Record<number, number> = {};
  const startCol = 2;
  for (let d = 1; d <= daysInMonth; d++) dayCols[d] = startCol + d - 1;

  let headerRow = 4;
  let dataEndRow = 24;
  let offCountRow = 32;

  for (let r = 0; r < Math.min(matrix.length, 50); r++) {
    const row = matrix[r] ?? [];
    for (let c = 0; c <= 6; c++) {
      if (String(row[c] ?? '').includes('성명')) headerRow = r;
    }
    const name = String(row[1] ?? '').trim();
    if (/^RN\s*M\s*$/i.test(name)) dataEndRow = r;
    if (/off\s*count/i.test(name) || /off\s*count/i.test(row.join(' '))) offCountRow = r;
  }

  const totalBase = startCol + daysInMonth;
  const summaryRows = findSummaryRows(matrix, 1, dataEndRow, offCountRow);

  return {
    sheetName,
    headerRow,
    nameCol: 1,
    teamCol: 0,
    dayCols,
    offCountRow,
    offCountCol: 2,
    dataEndRow,
    totalCols: findTotalCols(matrix, headerRow) ?? {
      d: totalBase,
      e: totalBase + 1,
      n: totalBase + 2,
      off: totalBase + 3,
    },
    summaryRows: summaryRows ?? undefined,
  };
}

function findLayout(matrix: CellMatrix, sheetName: string, month: number, fallback?: LayoutResult): LayoutResult | null {
  let headerRow = -1;
  let dayCols: Record<number, number> = {};
  let nameCol = 1;
  let teamCol = 0;

  for (let r = 0; r < Math.min(matrix.length, 35); r++) {
    const row = matrix[r] ?? [];
    for (let c = 0; c <= 6; c++) {
      const label = String(row[c] ?? '').trim();
      if (label === '성명' || label.includes('성명')) {
        const found = findDayColumnsInRow(row);
        if (Object.keys(found).length >= 10) {
          headerRow = r;
          dayCols = found;
          nameCol = c;
          teamCol = Math.max(0, c - 1);
          break;
        }
      }
    }
    if (headerRow >= 0) break;
  }

  if (headerRow < 0) {
    for (let r = 0; r < Math.min(matrix.length, 35); r++) {
      const found = findDayColumnsInRow(matrix[r] ?? []);
      if (Object.keys(found).length > Object.keys(dayCols).length) {
        headerRow = r;
        dayCols = found;
      }
    }
  }

  if (headerRow < 0 || Object.keys(dayCols).length < 10) {
    if (fallback) return { ...fallback, sheetName };
    if (matrixLooksLikeSchedule(matrix)) return buildDefaultLayout(matrix, sheetName, month);
    return null;
  }

  let offCountRow = matrix.length - 1;
  let offCountCol = Object.values(dayCols)[0] ?? 2;

  for (let r = headerRow + 1; r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    const joined = row.map((c) => String(c)).join(' ');
    if (/off\s*count/i.test(joined)) {
      offCountRow = r;
      offCountCol = Object.values(dayCols)[0] ?? 2;
      break;
    }
  }

  let dataEndRow = offCountRow;
  for (let r = headerRow + 1; r < offCountRow; r++) {
    const name = String(matrix[r]?.[nameCol] ?? '').trim();
    if (/^RN\s*(M|Day|Evening|Night)\s*$/i.test(name)) {
      dataEndRow = r;
      break;
    }
  }

  if (dataEndRow >= offCountRow) {
    for (let r = headerRow + 1; r < matrix.length; r++) {
      const name = String(matrix[r]?.[nameCol] ?? '').trim();
      if (/^RN\s*(M|Day|Evening|Night)\s*$/i.test(name)) {
        dataEndRow = r;
        break;
      }
    }
  }

  if (fallback && Object.keys(dayCols).length < MIN_DAY_COLUMNS) {
    const mergedDayCols =
      Object.keys(dayCols).length > 0 ? dayCols : { ...fallback.dayCols };
    return {
      ...fallback,
      sheetName,
      headerRow: headerRow >= 0 ? headerRow : fallback.headerRow,
      dayCols: mergedDayCols,
      offCountRow,
      offCountCol,
      dataEndRow,
    };
  }

  const totalCols =
    findTotalCols(matrix, headerRow) ?? (fallback?.totalCols ? { ...fallback.totalCols } : undefined);
  const summaryRows =
    findSummaryRows(matrix, nameCol, dataEndRow, offCountRow) ??
    (fallback?.summaryRows ? { ...fallback.summaryRows } : undefined);

  return {
    sheetName,
    headerRow,
    nameCol,
    teamCol,
    dayCols,
    offCountRow,
    offCountCol,
    dataEndRow,
    totalCols,
    summaryRows,
  };
}

function parseOffCount(matrix: CellMatrix, layout: LayoutResult): number {
  const row = matrix[layout.offCountRow] ?? [];
  const dayCol = Object.values(layout.dayCols)[0] ?? 2;
  const fromDayCol = Number(String(row[dayCol]).replace(/[^\d]/g, ''));
  if (fromDayCol >= 1 && fromDayCol <= 20) return fromDayCol;

  for (let c = 0; c < row.length; c++) {
    const n = Number(String(row[c]).replace(/[^\d]/g, ''));
    if (n >= 1 && n <= 20) return n;
  }
  return 8;
}

function scanMembersFallback(matrix: CellMatrix, layout: LayoutResult): StaffMember[] {
  const members: StaffMember[] = [];
  let currentTeam: TeamCode | null = null;

  for (let r = layout.headerRow + 1; r < Math.min(matrix.length, layout.offCountRow + 20); r++) {
    const row = matrix[r] ?? [];
    const teamLabel = String(row[layout.teamCol] ?? row[0] ?? '').trim();
    const nameRaw = pickNameFromRow(row, layout);

    if (!nameRaw) {
      const maybeMeta = String(row[layout.nameCol] ?? '').trim();
      if (/^RN\s*(M|Day|Evening|Night)\s*$/i.test(maybeMeta)) break;
      continue;
    }

    const labeledTeam = parseTeamLabel(teamLabel);
    if (labeledTeam && labeledTeam !== 'HN') currentTeam = labeledTeam;

    if (isHeadNurseRow(teamLabel, nameRaw)) {
      members.push({
        name: cleanStaffName(nameRaw),
        team: 'HN',
        isHeadNurse: true,
        rowIndex: r,
      });
      continue;
    }

    if (!looksLikeStaffName(nameRaw)) continue;

    const nurseTeam: TeamCode =
      currentTeam === 'A' || currentTeam === 'B' || currentTeam === 'C' ? currentTeam : 'A';
    members.push({
      name: cleanStaffName(nameRaw),
      team: nurseTeam,
      isHeadNurse: false,
      rowIndex: r,
    });
  }

  return members;
}

function parseMembers(matrix: CellMatrix, layout: LayoutResult): StaffMember[] {
  const members: StaffMember[] = [];
  let currentTeam: TeamCode | null = null;

  for (let r = layout.headerRow + 1; r < layout.dataEndRow; r++) {
    const row = matrix[r] ?? [];
    const teamLabel = String(row[layout.teamCol] ?? row[0] ?? '').trim();
    const nameRaw = pickNameFromRow(row, layout);

    if (!nameRaw) continue;

    const labeledTeam = parseTeamLabel(teamLabel);
    if (labeledTeam && labeledTeam !== 'HN') {
      currentTeam = labeledTeam;
    }

    if (isHeadNurseRow(teamLabel, nameRaw)) {
      members.push({
        name: cleanStaffName(nameRaw),
        team: 'HN',
        isHeadNurse: true,
        rowIndex: r,
      });
      currentTeam = 'HN';
      continue;
    }

    if (!currentTeam || currentTeam === 'HN') continue;
    if (!looksLikeStaffName(nameRaw)) continue;

    members.push({
      name: cleanStaffName(nameRaw),
      team: currentTeam,
      isHeadNurse: false,
      rowIndex: r,
    });
  }

  return members;
}

function parseMonthSheet(
  sheet: XLSX.WorkSheet,
  sheetName: string,
  month: number,
  year: number,
  fallbackLayout?: LayoutResult,
  memberTemplate?: StaffMember[]
): MonthSchedule | null {
  const matrix = sheetToMatrix(sheet);
  if (matrix.length === 0) return null;

  let layout = findLayout(matrix, sheetName, month, fallbackLayout);
  if (!layout && matrixLooksLikeSchedule(matrix)) {
    layout = buildDefaultLayout(matrix, sheetName, month);
  }
  if (!layout) return null;

  let members = parseMembers(matrix, layout);
  if (members.length === 0) {
    members = scanMembersFallback(matrix, layout);
  }
  if (members.length === 0 && memberTemplate?.length) {
    members = memberTemplate.map((m) => ({ ...m }));
  }
  if (members.length === 0) return null;

  const daysInMonth = new Date(year, month, 0).getDate();
  const offCount = parseOffCount(matrix, layout);

  const nameToRow = new Map<string, number>();
  for (let r = layout.headerRow + 1; r < layout.dataEndRow; r++) {
    const nameRaw = cleanStaffName(String(matrix[r]?.[layout.nameCol] ?? ''));
    if (nameRaw && !isMetaName(nameRaw)) nameToRow.set(nameRaw, r);
  }

  for (const member of members) {
    const row = nameToRow.get(member.name);
    if (row !== undefined) member.rowIndex = row;
  }

  const shifts: Record<number, Record<string, ShiftCode>> = {};
  const inputs: Record<number, Record<string, ShiftCode>> = {};

  for (let day = 1; day <= daysInMonth; day++) {
    shifts[day] = {};
    inputs[day] = {};
    const col = layout.dayCols[day];
    if (col === undefined) continue;

    for (const member of members) {
      const row = matrix[member.rowIndex] ?? [];
      const raw = normalizeShift(row[col]);
      inputs[day][member.name] = raw;
      shifts[day][member.name] = raw && !isPreferenceInput(raw) ? raw : '';
    }
  }

  return {
    month,
    sheetName,
    year,
    daysInMonth,
    offCount,
    layout,
    members,
    shifts,
    inputs,
  };
}

function inferYear(referenceMonths: MonthSchedule[], workingMonths: MonthSchedule[]): number {
  return new Date().getFullYear();
}

function harvestMembersFromWorkbook(workbook: XLSX.WorkBook, sheetNames: string[]): StaffMember[] {
  let best: StaffMember[] = [];
  for (const sheetName of sheetNames) {
    if (isExcludedSheetName(sheetName)) continue;
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = sheetToMatrix(sheet);
    if (!matrixLooksLikeSchedule(matrix)) continue;

    const meta = parseMonthFromSheetName(sheetName);
    const month = meta?.month ?? 6;
    const layout = buildDefaultLayout(matrix, sheetName, month);
    const members = scanMembersFallback(matrix, layout);
    if (members.length > best.length) best = members.map((m) => ({ ...m }));
  }
  return best;
}

function pickCanonicalMembers(referenceMonths: MonthSchedule[], workingMonths: MonthSchedule[]): StaffMember[] {
  const june = referenceMonths.find((m) => m.month === 6);
  if (june && june.members.length >= 10) return june.members.map((m) => ({ ...m }));

  const sorted = [...referenceMonths].sort((a, b) => b.members.length - a.members.length);
  if (sorted[0]?.members.length) return sorted[0].members.map((m) => ({ ...m }));

  const working = workingMonths.find((m) => m.members.length >= 10);
  if (working) return working.members.map((m) => ({ ...m }));

  return workingMonths[0]?.members ?? [];
}

export interface ParseDiagnostic {
  allSheetNames: string[];
  workingSheetNames: string[];
  parsedWorking: string[];
  parsedReference: string[];
  layoutFailed: string[];
}

type SheetMeta = { sheetName: string; meta: { month: number; working: boolean } };

function resolveWorkingSheetNames(sheetMetas: SheetMeta[]): Set<string> {
  const names = new Set<string>();
  for (const s of sheetMetas) {
    if (s.meta.working) names.add(s.sheetName);
  }
  if (names.size > 0) return names;

  const candidates = sheetMetas.filter((s) => !/연차|잔여|지침/i.test(s.sheetName));
  const has7 = candidates.some((s) => s.meta.month === 7);
  const has8 = candidates.some((s) => s.meta.month === 8);
  if (has7 && has8) {
    for (const s of candidates) {
      if (s.meta.month === 7 || s.meta.month === 8) names.add(s.sheetName);
    }
    return names;
  }

  const sorted = [...candidates].sort((a, b) => a.meta.month - b.meta.month);
  for (const s of sorted.slice(-2)) names.add(s.sheetName);
  return names;
}

function forceParseMonthSheet(
  sheet: XLSX.WorkSheet,
  sheetName: string,
  month: number,
  year: number,
  memberTemplate?: StaffMember[]
): MonthSchedule | null {
  const matrix = sheetToMatrix(sheet);
  if (!matrixLooksLikeSchedule(matrix)) return null;

  const layout = buildDefaultLayout(matrix, sheetName, month);
  let members = scanMembersFallback(matrix, layout);
  if (members.length === 0) members = parseMembers(matrix, layout);
  if (members.length === 0 && memberTemplate?.length) {
    members = memberTemplate.map((m) => ({ ...m }));
  }
  if (members.length === 0) return null;

  const daysInMonth = new Date(year, month, 0).getDate();
  const shifts: Record<number, Record<string, ShiftCode>> = {};
  const inputs: Record<number, Record<string, ShiftCode>> = {};

  for (let day = 1; day <= daysInMonth; day++) {
    shifts[day] = {};
    inputs[day] = {};
    const col = layout.dayCols[day];
    if (col === undefined) continue;
    for (const member of members) {
      const row = matrix[member.rowIndex] ?? [];
      const raw = normalizeShift(row[col]);
      inputs[day][member.name] = raw;
      shifts[day][member.name] = raw && !isPreferenceInput(raw) ? raw : '';
    }
  }

  return {
    month,
    sheetName,
    year,
    daysInMonth,
    offCount: parseOffCount(matrix, layout),
    layout,
    members,
    shifts,
    inputs,
  };
}

export function parseWorkbookBuffer(buffer: Buffer): WorkbookSchedule {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const referenceMonths: MonthSchedule[] = [];
  const workingMonths: MonthSchedule[] = [];
  const year = new Date().getFullYear();

  const diagnostic: ParseDiagnostic = {
    allSheetNames: [...workbook.SheetNames],
    workingSheetNames: [],
    parsedWorking: [],
    parsedReference: [],
    layoutFailed: [],
  };

  let templateLayout: LayoutResult | undefined;
  let memberTemplate: StaffMember[] | undefined;

  const sheetMetas = buildSheetMetas(workbook.SheetNames);

  const workingTargets = resolveWorkingSheetNames(sheetMetas);
  for (const s of sheetMetas) {
    if (workingTargets.has(s.sheetName)) s.meta.working = true;
  }

  const referenceFirst = [...sheetMetas].sort((a, b) => {
    if (a.meta.working !== b.meta.working) return a.meta.working ? 1 : -1;
    return a.meta.month - b.meta.month;
  });

  for (const { sheetName, meta } of referenceFirst) {
    if (meta.working) diagnostic.workingSheetNames.push(sheetName);

    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const data = parseMonthSheet(
      sheet,
      sheetName,
      meta.month,
      year,
      templateLayout,
      memberTemplate
    );

    if (!data) {
      if (meta.working) diagnostic.layoutFailed.push(sheetName);
      continue;
    }

    if (!templateLayout) templateLayout = data.layout as LayoutResult;
    if (data.members.length > (memberTemplate?.length ?? 0)) {
      memberTemplate = data.members.map((m) => ({ ...m }));
    }

    if (meta.working) {
      workingMonths.push(data);
      diagnostic.parsedWorking.push(sheetName);
    } else {
      referenceMonths.push(data);
      diagnostic.parsedReference.push(sheetName);
    }
  }

  if (!memberTemplate?.length) {
    const harvested = harvestMembersFromWorkbook(workbook, workbook.SheetNames);
    if (harvested.length > 0) memberTemplate = harvested;
  }

  if (workingMonths.length === 0 && diagnostic.workingSheetNames.length > 0) {
    const layoutTemplate = (templateLayout ?? referenceMonths[0]?.layout) as LayoutResult | undefined;
    const harvested =
      memberTemplate && memberTemplate.length > 0
        ? memberTemplate
        : harvestMembersFromWorkbook(workbook, workbook.SheetNames);
    const membersTpl =
      harvested.length > 0 ? harvested : pickCanonicalMembers(referenceMonths, []);

    for (const sheetName of diagnostic.workingSheetNames) {
      if (diagnostic.parsedWorking.includes(sheetName)) continue;
      const meta = sheetMetas.find((s) => s.sheetName === sheetName)?.meta;
      if (!meta) continue;
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;

      let data = parseMonthSheet(
        sheet,
        sheetName,
        meta.month,
        year,
        layoutTemplate,
        membersTpl.length > 0 ? membersTpl : undefined
      );

      if (!data) {
        data = forceParseMonthSheet(sheet, sheetName, meta.month, year, membersTpl);
      }

      if (data) {
        workingMonths.push(data);
        diagnostic.parsedWorking.push(sheetName);
        diagnostic.layoutFailed = diagnostic.layoutFailed.filter((n) => n !== sheetName);
      }
    }
  }

  workingMonths.sort((a, b) => a.month - b.month);
  referenceMonths.sort((a, b) => a.month - b.month);

  const members = pickCanonicalMembers(referenceMonths, workingMonths);
  const scheduleYear = inferYear(referenceMonths, workingMonths);

  for (const m of [...referenceMonths, ...workingMonths]) {
    m.year = scheduleYear;
    if (members.length > m.members.length) {
      m.members = members.map((cm) => {
        const existing = m.members.find((x) => x.name === cm.name);
        return existing ? { ...existing } : { ...cm };
      });
    }
  }

  const result: WorkbookSchedule & { _diagnostic?: ParseDiagnostic } = {
    year: scheduleYear,
    members,
    referenceMonths,
    workingMonths,
    originalWorkbookBase64: buffer.toString('base64'),
  };

  if (workingMonths.length === 0) {
    result._diagnostic = diagnostic;
  }

  return result;
}

export function formatParseError(diagnostic: ParseDiagnostic): string {
  const lines = ['편성할 _working 시트를 읽지 못했습니다.'];
  lines.push(`파일 내 시트: ${diagnostic.allSheetNames.join(', ') || '(없음)'}`);
  if (diagnostic.workingSheetNames.length === 0) {
    lines.push(
      '편성 대상 시트를 찾지 못했습니다. 예: "7월_working", "8월_working" 또는 "7월", "8월"'
    );
  } else {
    lines.push(`편성 대상 시트: ${diagnostic.workingSheetNames.join(', ')}`);
    if (diagnostic.layoutFailed.length > 0) {
      lines.push(`표 구조를 읽지 못한 시트: ${diagnostic.layoutFailed.join(', ')}`);
      lines.push('성명 열과 1~31일 열, HN/A/B/C 팀 구역이 있는지 확인해 주세요.');
    }
  }
  return lines.join('\n');
}

/** 날짜 열을 좁혀 한 화면에 더 많이 보이도록 조정 */
function applyNarrowColumnWidths(sheet: XLSX.WorkSheet, layout: LayoutResult) {
  const ref = sheet['!ref'];
  if (!ref) return;

  const range = XLSX.utils.decode_range(ref);
  const dayColValues = Object.values(layout.dayCols);
  const dayColSet = new Set(dayColValues);
  const firstDayCol = dayColValues.length > 0 ? Math.min(...dayColValues) : layout.nameCol + 1;
  const lastDayCol = dayColValues.length > 0 ? Math.max(...dayColValues) : firstDayCol + 30;

  const totalColSet = new Set(
    layout.totalCols ? Object.values(layout.totalCols) : []
  );

  const cols: { wch: number }[] = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    if (c === layout.teamCol) {
      cols.push({ wch: 4.5 });
    } else if (c === layout.nameCol) {
      cols.push({ wch: 12 });
    } else if (totalColSet.has(c)) {
      cols.push({ wch: 4 });
    } else if (dayColSet.has(c) || (c >= firstDayCol && c <= lastDayCol)) {
      cols.push({ wch: 2.8 });
    } else {
      cols.push({ wch: 4 });
    }
  }
  sheet['!cols'] = cols;
}

export function writeScheduleToWorkbook(data: WorkbookSchedule): Buffer {
  const buffer = Buffer.from(data.originalWorkbookBase64, 'base64');
  const workbook = XLSX.read(buffer, { type: 'buffer' });

  for (const month of data.workingMonths) {
    const sheet = workbook.Sheets[month.sheetName];
    if (!sheet) continue;

    const matrix = sheetToMatrix(sheet);
    const layout = month.layout as LayoutResult;

    for (let day = 1; day <= month.daysInMonth; day++) {
      const col = layout.dayCols[day];
      if (col === undefined) continue;

      for (const member of month.members) {
        const shift = month.shifts[day]?.[member.name] ?? '';
        const input = month.inputs[day]?.[member.name] ?? '';
        let value = '';
        if (shift === 'Off') value = 'OF';
        else if (shift) value = shift;
        else if (input === 'W') value = 'w';
        else if (input === 'WO') value = 'wo';
        else if (input === 'WD') value = 'wd';
        else if (input === 'WE') value = 'we';
        else value = '';

        if (!matrix[member.rowIndex]) matrix[member.rowIndex] = [];
        matrix[member.rowIndex]![col] = value;
      }
    }

    writeSheetSummaries(matrix, month, layout);

    const newSheet = XLSX.utils.aoa_to_sheet(matrix);
    applyNarrowColumnWidths(newSheet, layout);
    workbook.Sheets[month.sheetName] = newSheet;
  }

  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function toClientPayload(data: WorkbookSchedule) {
  const teamCounts = { A: 0, B: 0, C: 0, HN: 0 };
  for (const m of data.members) {
    if (m.team in teamCounts) teamCounts[m.team as keyof typeof teamCounts]++;
  }

  return {
    year: data.year,
    members: data.members.map((m) => ({
      name: m.name,
      team: m.team,
      isHeadNurse: m.isHeadNurse,
    })),
    teamCounts,
    referenceMonths: data.referenceMonths.map((m) => ({
      month: m.month,
      sheetName: m.sheetName,
      offCount: m.offCount,
    })),
    workingMonths: data.workingMonths.map((m) => ({
      month: m.month,
      sheetName: m.sheetName,
      daysInMonth: m.daysInMonth,
      offCount: m.offCount,
      shifts: Object.fromEntries(Object.entries(m.shifts).map(([day, row]) => [day, row])),
      wanted: Object.fromEntries(
        Object.entries(m.inputs).map(([day, row]) => [
          day,
          Object.fromEntries(
            Object.entries(row)
              .filter(([, v]) => v === 'W' || v === 'WO' || v === 'WD' || v === 'WE')
              .map(([name, v]) => [name, v])
          ),
        ])
      ),
    })),
    originalWorkbookBase64: data.originalWorkbookBase64,
  };
}

export function fromClientPayload(payload: ReturnType<typeof toClientPayload>): WorkbookSchedule {
  const workingMonths: MonthSchedule[] = payload.workingMonths.map((wm) => {
    const shifts: Record<number, Record<string, ShiftCode>> = {};
    for (const [day, row] of Object.entries(wm.shifts)) {
      shifts[Number(day)] = row as Record<string, ShiftCode>;
    }
    return {
      month: wm.month,
      sheetName: wm.sheetName,
      year: payload.year,
      daysInMonth: wm.daysInMonth,
      offCount: wm.offCount,
      layout: {
        sheetName: wm.sheetName,
        headerRow: 4,
        nameCol: 1,
        teamCol: 0,
        dayCols: {},
        offCountRow: 32,
        offCountCol: 2,
      },
      members: payload.members.map((m, i) => ({
        name: m.name,
        team: m.team as TeamCode,
        isHeadNurse: m.isHeadNurse,
        rowIndex: i + 7,
      })),
      shifts,
      inputs: {},
    };
  });

  return {
    year: payload.year,
    members: payload.members.map((m, i) => ({
      name: m.name,
      team: m.team as TeamCode,
      isHeadNurse: m.isHeadNurse,
      rowIndex: i + 7,
    })),
    referenceMonths: [],
    workingMonths,
    originalWorkbookBase64: payload.originalWorkbookBase64,
  };
}
