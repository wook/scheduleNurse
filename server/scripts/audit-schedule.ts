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
const scheduled = generateSchedule(parsed);

const june = parsed.referenceMonths.find((m) => m.month === 6);
const july = scheduled.workingMonths.find((m) => m.month === 7)!;

console.log('=== 6월 마지막날 N → 7월 1일 N 이어짐 ===');
if (june) {
  const last = june.daysInMonth;
  for (const m of scheduled.members.filter((x) => !x.isHeadNurse)) {
    const jun29 = june.shifts[last - 1]?.[m.name] ?? '';
    const jun30 = june.shifts[last]?.[m.name] ?? '';
    const jul1 = july.shifts[1]?.[m.name] ?? '';
    if (jun30 === 'N' && jun29 !== 'N') {
      const ok = jul1 === 'N' ? 'OK' : 'MISSING';
      console.log(`  ${m.name}: 6/${last - 1}=${jun29} 6/${last}=${jun30} → 7/1=${jul1} [${ok}]`);
    }
  }
}

function auditMonth(label: string, month: typeof july, members: typeof scheduled.members) {
  console.log(`\n=== ${label} ===`);
  let emptyCells = 0;
  let badDays = 0;

  for (let day = 1; day <= month.daysInMonth; day++) {
    let dayEmpty = 0;
    for (const m of members) {
      if (!month.shifts[day]?.[m.name]) emptyCells++, dayEmpty++;
    }

    const ns = members.filter((x) => !x.isHeadNurse);
    const d = ns.filter((n) => month.shifts[day]?.[n.name] === 'D').length;
    const e = ns.filter((n) => month.shifts[day]?.[n.name] === 'E').length;
    const n = ns.filter((n) => month.shifts[day]?.[n.name] === 'N').length;
    if (dayEmpty > 0 || d !== 3 || e !== 3 || n !== 2) {
      badDays++;
      if (badDays <= 10) console.log(`Day ${day}: D=${d} E=${e} N=${n} empty=${dayEmpty}`);
    }
  }
  console.log(`Empty cells: ${emptyCells}, irregular days: ${badDays}/${month.daysInMonth}`);
}

for (const wm of scheduled.workingMonths) {
  auditMonth(wm.sheetName.trim(), wm, scheduled.members);
}
