import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as XLSX from 'xlsx';
import { parseWorkbookBuffer, writeScheduleToWorkbook } from '../src/utils/excelParser.js';
import { generateSchedule } from '../src/utils/scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const store = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/store.json'), 'utf-8'));
const buf = Buffer.from(JSON.parse(store.schedules.at(-1).data_json).originalWorkbookBase64, 'base64');

const parsed = parseWorkbookBuffer(buf);
const scheduled = generateSchedule(parsed);
const out = writeScheduleToWorkbook(scheduled);

const wb = XLSX.read(out, { type: 'buffer' });
const july = scheduled.workingMonths.find((m) => m.month === 7)!;
const sheet = wb.Sheets[july.sheetName]!;

const layout = july.layout;
console.log('summaryRows', layout.summaryRows);
console.log('totalCols', layout.totalCols);

const get = (r: number, c: number) => sheet[XLSX.utils.encode_cell({ r, c })]?.v ?? '';

console.log('\nDay 1 counts (RN M/D/E/N rows):');
if (layout.summaryRows) {
  const c = layout.dayCols[1]!;
  console.log('M', get(layout.summaryRows.m, c));
  console.log('D', get(layout.summaryRows.day, c));
  console.log('E', get(layout.summaryRows.evening, c));
  console.log('N', get(layout.summaryRows.night, c));
}

console.log('\nRN 서세종 monthly totals:');
const m = scheduled.members.find((x) => x.name.includes('서세종'))!;
if (layout.totalCols) {
  console.log('D', get(m.rowIndex, layout.totalCols.d));
  console.log('E', get(m.rowIndex, layout.totalCols.e));
  console.log('N', get(m.rowIndex, layout.totalCols.n));
  console.log('OFF', get(m.rowIndex, layout.totalCols.off));
}
