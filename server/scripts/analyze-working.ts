import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const store = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/store.json'), 'utf-8'));
const data = JSON.parse(store.schedules[store.schedules.length - 1].data_json);
const wb = XLSX.read(Buffer.from(data.originalWorkbookBase64, 'base64'), { type: 'buffer' });

const working = wb.SheetNames.filter((n) => /working/i.test(n));
for (const name of working) {
  console.log('\n===', JSON.stringify(name), '===');
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name]!, { header: 1, defval: '' });
  for (let r = 0; r < Math.min(35, aoa.length); r++) {
    const row = aoa[r] ?? [];
    const c0 = String(row[0] ?? '');
    const c1 = String(row[1] ?? '');
    if (c0 || c1 || (r >= 4 && r <= 12)) {
      console.log(
        r,
        JSON.stringify(c0),
        '|',
        JSON.stringify(c1),
        '|',
        [2, 3, 4, 5].map((i) => JSON.stringify(row[i])).join(' ')
      );
    }
  }
}
