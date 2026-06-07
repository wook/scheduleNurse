import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db.js';
import { signToken } from '../middleware/auth.js';

const router = Router();

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/signup', (req, res) => {
  const { email, password, passwordConfirm } = req.body as {
    email?: string;
    password?: string;
    passwordConfirm?: string;
  };

  if (!email?.trim() || !password || !passwordConfirm) {
    res.status(400).json({ error: '모든 항목을 입력해 주세요.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (!emailRegex.test(normalizedEmail)) {
    res.status(400).json({ error: '올바른 이메일 주소를 입력해 주세요.' });
    return;
  }

  if (password.length < 6) {
    res.status(400).json({ error: '비밀번호는 6자 이상이어야 합니다.' });
    return;
  }

  if (password !== passwordConfirm) {
    res.status(400).json({ error: '비밀번호가 일치하지 않습니다.' });
    return;
  }

  if (db.findUserByEmail(normalizedEmail)) {
    res.status(409).json({ error: '이미 가입된 이메일입니다.' });
    return;
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const user = db.createUser(normalizedEmail, passwordHash);
  const token = signToken({ userId: user.id, email: user.email });

  res.status(201).json({
    token,
    user: { id: user.id, email: user.email },
  });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };

  if (!email?.trim() || !password) {
    res.status(400).json({ error: '이메일과 비밀번호를 입력해 주세요.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = db.findUserByEmail(normalizedEmail);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    res.status(401).json({ error: '이메일 또는 비밀번호가 올바르지 않습니다.' });
    return;
  }

  const token = signToken({ userId: user.id, email: user.email });

  res.json({
    token,
    user: { id: user.id, email: user.email },
  });
});

export default router;
