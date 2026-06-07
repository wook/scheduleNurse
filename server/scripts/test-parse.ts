import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseWorkbookBuffer } from '../src/utils/excelParser.js';
import { generateSchedule } from '../src/utils/scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const store = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/store.json'), 'utf-8'));
const data = JSON.parse(store.schedules[store.schedules.length - 1].data_json);
const buf = Buffer.from(data.originalWorkbookBase64, 'base64');

const parsed = parseWorkbookBuffer(buf);
console.log('Members:', parsed.members.length);
for (const m of parsed.members) {
  console.log(`  [${m.team}] ${m.name}${m.isHeadNurse ? ' (HN)' : ''}`);
}

const counts = { A: 0, B: 0, C: 0, HN: 0 };
for (const m of parsed.members) counts[m.team as keyof typeof counts]++;

console.log('Team counts:', counts);
console.log('Reference months:', parsed.referenceMonths.length);
console.log('Working months:', parsed.workingMonths.map((m) => m.sheetName));

const scheduled = generateSchedule(parsed);
const july = scheduled.workingMonths[0]!;
const day5 = july.shifts[5] ?? {};
const onDuty = { D: 0, E: 0, N: 0 };
for (const m of parsed.members.filter((x) => !x.isHeadNurse)) {
  const s = day5[m.name];
  if (s === 'D' || s === 'E' || s === 'N') onDuty[s]++;
}
console.log('July 5 coverage:', onDuty);
