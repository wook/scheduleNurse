import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseWorkbookBuffer } from '../src/utils/excelParser.js';
import { generateSchedule } from '../src/utils/scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function countN(month: { shifts: Record<number, Record<string, string>>; daysInMonth: number }, name: string) {
  let c = 0;
  for (let d = 1; d <= month.daysInMonth; d++) {
    if (month.shifts[d]?.[name] === 'N') c++;
  }
  return c;
}

const storePath = path.join(__dirname, '../data/store.json');
if (!fs.existsSync(storePath)) {
  console.log('no store');
  process.exit(0);
}

const store = JSON.parse(fs.readFileSync(storePath, 'utf-8'));
const last = store.schedules?.at(-1);
if (!last) process.exit(0);

const orig = Buffer.from(JSON.parse(last.data_json).originalWorkbookBase64, 'base64');
const data = generateSchedule(parseWorkbookBuffer(orig));

console.log('=== N count per nurse (working months) ===');
for (const month of data.workingMonths) {
  console.log(`\n${month.sheetName}:`);
  const nurses = month.members.filter((m) => !m.isHeadNurse);
  const counts = nurses.map((m) => ({ name: m.name, n: countN(month, m.name) }));
  counts.sort((a, b) => a.n - b.n);
  for (const c of counts) console.log(`  ${c.name}: N=${c.n}`);
  const zeros = counts.filter((c) => c.n === 0);
  const over6 = counts.filter((c) => c.n > 6);
  if (zeros.length) console.log('  !! N=0:', zeros.map((z) => z.name).join(', '));
  if (over6.length) console.log('  !! N>6:', over6.map((z) => z.name).join(', '));
}

const july = data.workingMonths.find((m) => m.month === 7);
const june = data.referenceMonths.find((m) => m.month === 6);
if (july && june) {
  console.log('\n=== June last day -> July day 1 boundary ===');
  const lastDay = june.daysInMonth;
  for (const m of june.members.filter((x) => !x.isHeadNurse)) {
    const d1 = june.shifts[lastDay]?.[m.name] ?? '';
    const d0 = june.shifts[lastDay - 1]?.[m.name] ?? '';
    const j1 = july.shifts[1]?.[m.name] ?? '';
    if (d1 === 'N' || d0 === 'N') {
      const expect = d1 === 'N' && d0 === 'N' ? 'Off' : d1 === 'N' ? 'N' : '-';
      const ok = expect === '-' || j1 === expect;
      console.log(
        `  ${m.name}: 6/${lastDay - 1}=${d0 || '-'} 6/${lastDay}=${d1 || '-'} -> 7/1=${j1 || '-'} (expect ${expect}) ${ok ? 'OK' : 'FAIL'}`
      );
    }
  }
}
