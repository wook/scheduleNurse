import {
  formatParseError,
  fromClientPayload,
  parseWorkbookBuffer,
  ParseDiagnostic,
  toClientPayload,
  writeScheduleToWorkbook,
} from './excelParser.js';
import { generateSchedule } from './scheduler.js';
import { WorkbookSchedule } from '../types/schedule.js';

export type ClientScheduleData = ReturnType<typeof toClientPayload>;

export class WorkbookParseError extends Error {
  diagnostic?: ParseDiagnostic;

  constructor(message: string, diagnostic?: ParseDiagnostic) {
    super(message);
    this.name = 'WorkbookParseError';
    this.diagnostic = diagnostic;
  }
}

export function processUploadedWorkbook(buffer: Buffer): WorkbookSchedule {
  const parsed = parseWorkbookBuffer(buffer) as WorkbookSchedule & {
    _diagnostic?: ParseDiagnostic;
  };
  if (parsed.workingMonths.length === 0) {
    const diagnostic = parsed._diagnostic;
    throw new WorkbookParseError(
      diagnostic
        ? formatParseError(diagnostic)
        : '편성할 시트(예: 7월_working, 8월_working)를 찾을 수 없습니다.',
      diagnostic
    );
  }
  return generateSchedule(parsed);
}

export function workbookToClient(data: WorkbookSchedule): ClientScheduleData {
  return toClientPayload(data);
}

export function clientToWorkbook(payload: ClientScheduleData, existing?: WorkbookSchedule): WorkbookSchedule {
  if (existing) {
    const merged = { ...existing };
    for (const wm of payload.workingMonths) {
      const target = merged.workingMonths.find((m) => m.sheetName === wm.sheetName);
      if (!target) continue;
      for (const [day, row] of Object.entries(wm.shifts)) {
        target.shifts[Number(day)] = row as typeof target.shifts[number];
      }
    }
    return merged;
  }
  return fromClientPayload(payload);
}

export function exportWorkbookBuffer(data: WorkbookSchedule): Buffer {
  return writeScheduleToWorkbook(data);
}
