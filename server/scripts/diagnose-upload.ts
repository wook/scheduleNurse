import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as XLSX from 'xlsx';
import {
  formatParseError,
  parseMonthFromSheetName,
  parseWorkbookBuffer,
} from '../src/utils/excelParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function diagnoseBuffer(buf: Buffer, label: string) {
  console.log(`\n######## ${label} ########`);
  const wb = XLSX.read(buf, { type: 'buffer', sheetRows: 40 });
  console.log('Sheets:', wb.SheetNames.map((s) => JSON.stringify(s)).join(', '));

  for (const sheetName of wb.SheetNames) {
    const meta = parseMonthFromSheetName(sheetName);
    if (!meta?.working) continue;
    console.log(`\n--- Working sheet: ${JSON.stringify(sheetName)} ---`);
    const sheet = wb.Sheets[sheetName];
    if (!sheet) {
      console.log('  MISSING sheet object');
      continue;
    }
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    console.log('  rows(sample):', aoa.length);
    for (let r = 0; r < Math.min(35, aoa.length); r++) {
      const row = aoa[r] ?? [];
      const c0 = String(row[0] ?? '');
      const c1 = String(row[1] ?? '');
      if (c0 || c1 || r <= 6) {
        console.log(`  R${r}`, JSON.stringify(c0), '|', JSON.stringify(c1), '|', JSON.stringify(row[2]));
      }
    }
  }

  const result = parseWorkbookBuffer(buf) as ReturnType<typeof parseWorkbookBuffer> & {
    _diagnostic?: Parameters<typeof formatParseError>[0];
  };
  console.log('\nParse result: working=', result.workingMonths.length);
  if (result.workingMonths.length) {
    console.log('  sheets:', result.workingMonths.map((m) => m.sheetName));
    console.log('  members:', result.members.length);
  }
  if (result._diagnostic) {
    console.log('\n' + formatParseError(result._diagnostic));
  }
}

const storePath = path.join(__dirname, '../data/store.json');
if (fs.existsSync(storePath)) {
  const store = JSON.parse(fs.readFileSync(storePath, 'utf-8'));
  const last = store.schedules?.[store.schedules.length - 1];
  if (last) {
    const data = JSON.parse(last.data_json);
    diagnoseBuffer(Buffer.from(data.originalWorkbookBase64, 'base64'), 'STORED UPLOAD');
  }
}

const argPath = process.argv[2];
if (argPath && fs.existsSync(argPath)) {
  diagnoseBuffer(fs.readFileSync(argPath), argPath);
}
