import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const store = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/store.json'), 'utf-8'));
const data = JSON.parse(store.schedules[store.schedules.length - 1].data_json);
const wb = XLSX.read(Buffer.from(data.originalWorkbookBase64, 'base64'), { type: 'buffer' });

const june = wb.SheetNames.find((n) => /6\s*월/i.test(n) && !/working/i.test(n))!;
const sheet = wb.Sheets[june]!;
const ref = sheet['!ref']!;
const range = XLSX.utils.decode_range(ref);

const aoa: unknown[][] = [];
for (let r = range.s.r; r <= range.e.r; r++) {
  const row: unknown[] = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    row.push(sheet[XLSX.utils.encode_cell({ r, c })]?.v ?? '');
  }
  aoa.push(row);
}

console.log('Row 4 (header) all cols:');
aoa[4]?.forEach((c, i) => {
  if (String(c) !== '') console.log(`  col${i}:`, JSON.stringify(c));
});

console.log('\nRow 9 (RN 서세종):');
aoa[9]?.forEach((c, i) => {
  if (String(c) !== '') console.log(`  col${i}:`, JSON.stringify(c));
});

console.log('\nSummary rows 24-27, cols 2-6 and totals cols:');
for (let r = 24; r <= 27; r++) {
  const row = aoa[r] ?? [];
  console.log(
    `R${r}`,
    row[1],
    'day1-5:',
    row.slice(2, 7),
    'last cols:',
    row.slice(32).map((c) => JSON.stringify(c))
  );
}
