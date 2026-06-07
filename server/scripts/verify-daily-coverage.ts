import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseWorkbookBuffer } from '../src/utils/excelParser.js';
import { generateSchedule } from '../src/utils/scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const store = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/store.json'), 'utf-8'));
const orig = Buffer.from(JSON.parse(store.schedules.at(-1).data_json).originalWorkbookBase64, 'base64');
const data = generateSchedule(parseWorkbookBuffer(orig));

const july = data.workingMonths.find((m) => m.month === 7);
const june = data.referenceMonths.find((m) => m.month === 6);
if (!july || !june) process.exit(0);

const last = june.daysInMonth;
for (const name of ['RN 나희정', 'RN 정애리']) {
  const d0 = june.shifts[last - 1]?.[name] ?? '';
  const d1 = june.shifts[last]?.[name] ?? '';
  const j1 = july.shifts[1]?.[name] ?? '';
  const expect = d1 === 'N' && d0 === 'N' ? 'Off' : d1 === 'N' ? 'N' : '?';
  console.log(`${name}: 6/${last - 1}=${d0} 6/${last}=${d1} -> 7/1=${j1} (expect ${expect})`);
}

console.log('\n=== Daily D/E/N mismatches (July) ===');
let bad = 0;
for (let d = 1; d <= july.daysInMonth; d++) {
  let dc = 0,
    ec = 0,
    nc = 0;
  for (const m of july.members.filter((x) => !x.isHeadNurse)) {
    const s = july.shifts[d]?.[m.name] ?? '';
    if (s === 'D') dc++;
    if (s === 'E') ec++;
    if (s === 'N') nc++;
  }
  if (dc !== 3 || ec !== 3 || nc !== 2) {
    bad++;
    console.log(`  day ${d}: D=${dc} E=${ec} N=${nc}`);
  }
}
if (bad === 0) console.log('  All days D=3 E=3 N=2 OK');
