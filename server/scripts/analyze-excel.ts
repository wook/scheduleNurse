import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const store = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/store.json'), 'utf-8'));
const sched = store.schedules[store.schedules.length - 1];
const data = JSON.parse(sched.data_json);
const buf = Buffer.from(data.originalWorkbookBase64, 'base64');
const wb = XLSX.read(buf, { type: 'buffer' });

const juneName = wb.SheetNames.find((n) => /6\s*월/i.test(n) && !/working/i.test(n))!;
const sheet = wb.Sheets[juneName]!;
const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

console.log('June sheet name:', JSON.stringify(juneName));
console.log('Total rows:', aoa.length);

for (let r = 0; r < aoa.length; r++) {
  const row = aoa[r] ?? [];
  const joined = row.map((c) => String(c)).join(' ');
  if (/off\s*count|오프|잔여/i.test(joined)) {
    console.log('OFF row', r, row.slice(0, 15).map((c) => JSON.stringify(c)).join(' | '));
  }
}

for (let r = 20; r < Math.min(50, aoa.length); r++) {
  const row = aoa[r] ?? [];
  const c0 = String(row[0] ?? '');
  const c1 = String(row[1] ?? '');
  if (c0 || c1) {
    console.log(r, JSON.stringify(c0), '|', JSON.stringify(c1), '|', JSON.stringify(row[2]));
  }
}
