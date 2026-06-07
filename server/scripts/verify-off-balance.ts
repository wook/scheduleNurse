import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseWorkbookBuffer } from '../src/utils/excelParser.js';
import { generateSchedule } from '../src/utils/scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const store = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/store.json'), 'utf-8'));
const orig = Buffer.from(JSON.parse(store.schedules.at(-1).data_json).originalWorkbookBase64, 'base64');
const data = generateSchedule(parseWorkbookBuffer(orig));

function countOff(month: { shifts: Record<number, Record<string, string>>; daysInMonth: number; inputs: Record<number, Record<string, string>>; offCount: number }, name: string) {
  let off = 0;
  let wo = 0;
  for (let d = 1; d <= month.daysInMonth; d++) {
    if (month.shifts[d]?.[name] === 'Off') off++;
    if (month.inputs[d]?.[name] === 'WO' || month.inputs[d]?.[name] === 'W') wo++;
  }
  return { off, wo, target: month.offCount + wo };
}

for (const month of data.workingMonths) {
  console.log(`\n=== ${month.sheetName} (Off Count ${month.offCount}) ===`);
  const nurses = month.members.filter((m) => !m.isHeadNurse);
  const stats = nurses.map((m) => ({ name: m.name, ...countOff(month, m.name) }));
  stats.sort((a, b) => a.off - b.off);
  for (const s of stats) {
    const flag = s.off < month.offCount ? ' LOW' : s.off > s.target ? ' HIGH' : '';
    console.log(`  ${s.name}: Off=${s.off} (target≥${s.target}, base=${month.offCount})${flag}`);
  }
  const offs = stats.map((s) => s.off);
  console.log(`  range: ${Math.min(...offs)} ~ ${Math.max(...offs)}, spread=${Math.max(...offs) - Math.min(...offs)}`);
}
