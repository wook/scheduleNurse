import * as XLSX from 'xlsx';

/** 개발·테스트용 샘플 엑셀 (실제 병동 포맷) */
export function createSampleWorkbook(): Buffer {
  const wb = XLSX.utils.book_new();
  const year = new Date().getFullYear();

  const makeMonth = (month: number, working: boolean) => {
    const days = new Date(year, month, 0).getDate();
    const rows: (string | number)[][] = [];

    const header: (string | number)[] = ['', '성명'];
    for (let d = 1; d <= days; d++) header.push(d);
    rows.push(header);

    const weekdays: (string | number)[] = ['', ''];
    const labels = ['일', '월', '화', '수', '목', '금', '토'];
    for (let d = 1; d <= days; d++) {
      weekdays.push(labels[new Date(year, month - 1, d).getDay()]!);
    }
    rows.push(weekdays);
    rows.push([]);

    const sections: [string, string[]][] = [
      ['Head', ['HN  최수진']],
      ['A', ['RN 서세종', 'RN 김은영', 'RN 이유나', 'RN 나희정']],
      ['B', ['RN 기미은', 'RN 정애리', 'RN 이진영', 'RN 김현동']],
      ['C', ['RN 손은수', 'RN 박원우', 'RN 고성실', 'RN 김예솔']],
    ];

    for (const [team, names] of sections) {
      rows.push([]);
      for (let i = 0; i < names.length; i++) {
        const row: (string | number)[] = [i === 0 ? team : '', names[i]!];
        for (let d = 1; d <= days; d++) {
          if (working && team === 'A' && names[i] === 'RN 서세종' && d === 4) row.push('w');
          else if (!working) row.push(d % 7 === 0 ? 'OF' : ['D', 'E', 'N', 'OF'][d % 4]!);
          else row.push('');
        }
        rows.push(row);
      }
    }

    rows.push([]);
    rows.push(['', 'RN M', ...Array(days).fill(1)]);
    rows.push(['', 'RN Day', ...Array(days).fill(3)]);
    rows.push(['', 'RN Evening', ...Array(days).fill(3)]);
    rows.push(['', 'RN Night', ...Array(days).fill(2)]);
    rows.push([]);
    rows.push(['', 'Off count', month === 7 ? 8 : 11]);

    const sheet = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, sheet, working ? `${month}월_working` : `${String(month).padStart(2, '0')}월`);
  };

  for (let m = 1; m <= 6; m++) makeMonth(m, false);
  makeMonth(7, true);
  makeMonth(8, true);

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
