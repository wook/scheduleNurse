/** WO/WD/WE = 희망 근무(Off/Day/Evening), W = Off 희망(기존) */
export type ShiftCode = 'D' | 'E' | 'N' | 'M' | 'Off' | 'W' | 'WO' | 'WD' | 'WE' | '';
export type TeamCode = 'A' | 'B' | 'C' | 'HN';

export interface StaffMember {
  name: string;
  team: TeamCode;
  isHeadNurse: boolean;
  rowIndex: number;
}

export interface SummaryRows {
  m: number;
  day: number;
  evening: number;
  night: number;
}

export interface TotalCols {
  d: number;
  e: number;
  n: number;
  off: number;
}

export interface SheetLayout {
  sheetName: string;
  headerRow: number;
  nameCol: number;
  teamCol: number;
  dayCols: Record<number, number>;
  offCountRow: number;
  offCountCol: number;
  dataEndRow?: number;
  summaryRows?: SummaryRows;
  totalCols?: TotalCols;
}

export interface MonthSchedule {
  month: number;
  sheetName: string;
  year: number;
  daysInMonth: number;
  offCount: number;
  layout: SheetLayout;
  members: StaffMember[];
  /** day -> name -> shift (출력/편성 결과) */
  shifts: Record<number, Record<string, ShiftCode>>;
  /** day -> name -> 원본 입력 (W 등) */
  inputs: Record<number, Record<string, ShiftCode>>;
}

export interface WorkbookSchedule {
  year: number;
  members: StaffMember[];
  referenceMonths: MonthSchedule[];
  workingMonths: MonthSchedule[];
  originalWorkbookBase64: string;
}

export interface StaffStats {
  nightCount: number;
  offCount: number;
}
