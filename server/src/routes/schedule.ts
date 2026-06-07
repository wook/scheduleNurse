import { Router } from 'express';
import multer from 'multer';
import { db } from '../db.js';
import { AuthRequest, authMiddleware } from '../middleware/auth.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  clientToWorkbook,
  ClientScheduleData,
  exportWorkbookBuffer,
  processUploadedWorkbook,
  WorkbookParseError,
  workbookToClient,
} from '../utils/spreadsheet.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', '..', 'data');
import { WorkbookSchedule } from '../types/schedule.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.use(authMiddleware);

function getUserSchedule(userId: number): WorkbookSchedule | null {
  const row = db.getLatestSchedule(userId);
  if (!row) return null;
  return JSON.parse(row.data_json) as WorkbookSchedule;
}

function saveUserSchedule(userId: number, data: WorkbookSchedule) {
  const months = data.workingMonths.map((m) => `${m.month}월`).join(', ');
  const name = `${data.year}년 근무표 (${months})`;
  db.saveSchedule(userId, name, JSON.stringify(data));
}

router.get('/current', (req: AuthRequest, res) => {
  const data = getUserSchedule(req.user!.userId);
  res.json({ data: data ? workbookToClient(data) : null });
});

router.put('/current', (req: AuthRequest, res) => {
  const payload = req.body as ClientScheduleData;
  if (!payload?.workingMonths?.length) {
    res.status(400).json({ error: '올바르지 않은 근무표 데이터입니다.' });
    return;
  }
  const existing = getUserSchedule(req.user!.userId);
  const data = clientToWorkbook(payload, existing ?? undefined);
  saveUserSchedule(req.user!.userId, data);
  res.json({ ok: true, data: workbookToClient(data) });
});

router.post('/upload', upload.single('file'), (req: AuthRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: '파일을 선택해 주세요.' });
    return;
  }

  try {
    const data = processUploadedWorkbook(req.file.buffer);
    saveUserSchedule(req.user!.userId, data);
    res.json({
      data: workbookToClient(data),
      message: `${data.workingMonths.map((m) => m.sheetName).join(', ')} 근무 편성을 완료했습니다.`,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : '파일을 읽을 수 없습니다. Excel 형식과 시트 구조를 확인해 주세요.';
    console.error('[upload]', message);

    if (req.file) {
      try {
        if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
        fs.writeFileSync(path.join(dataDir, 'last-upload-failed.xlsx'), req.file.buffer);
      } catch {
        /* ignore debug write errors */
      }
    }

    const diagnostic = err instanceof WorkbookParseError ? err.diagnostic : undefined;
    res.status(400).json({ error: message, diagnostic });
  }
});

router.get('/download', (req: AuthRequest, res) => {
  const data = getUserSchedule(req.user!.userId);
  if (!data) {
    res.status(404).json({ error: '저장된 근무표가 없습니다. 먼저 Excel 파일을 업로드해 주세요.' });
    return;
  }

  const buffer = exportWorkbookBuffer(data);
  const label = data.workingMonths.map((m) => `${m.month}월`).join('_');
  const filename = `근무표_${data.year}_${label}.xlsx`;

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
  res.send(buffer);
});

export default router;
