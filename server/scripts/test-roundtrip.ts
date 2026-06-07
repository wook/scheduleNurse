import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseWorkbookBuffer, writeScheduleToWorkbook, formatParseError } from '../src/utils/excelParser.js';
import { generateSchedule } from '../src/utils/scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const store = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/store.json'), 'utf-8'));
const orig = Buffer.from(JSON.parse(store.schedules.at(-1).data_json).originalWorkbookBase64, 'base64');

console.log('=== Original ===');
const p1 = parseWorkbookBuffer(orig);
console.log('working', p1.workingMonths.length, p1.workingMonths.map((m) => m.sheetName));

const exported = writeScheduleToWorkbook(generateSchedule(p1));
console.log('\n=== After export re-parse ===');
const p2 = parseWorkbookBuffer(exported) as ReturnType<typeof parseWorkbookBuffer> & { _diagnostic?: unknown };
console.log('working', p2.workingMonths.length);
if (p2.workingMonths.length === 0 && (p2 as any)._diagnostic) {
  console.log(formatParseError((p2 as any)._diagnostic));
}
