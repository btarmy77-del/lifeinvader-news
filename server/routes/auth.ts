import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, logActivity } from '../db/index.js';
import { hashPassword, signJwt, verifyPassword } from '../crypto.js';
import {
  AUTH_COOKIE_NAME,
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { envConfig } from '../config.js';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  password: z.string().min(6).max(128),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function setSessionCookie(res: import('express').Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: envConfig.nodeEnv === 'production',
    maxAge: 1000 * 60 * 60 * 24 * 7,
    path: '/',
  });
}

authRouter.post('/register', async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid registration details.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await db.get<{ id: string }>(
      'SELECT id FROM users WHERE LOWER(email) = ?',
      [email]
    );
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const name = parsed.data.name.trim();
    const role = 'editor';

    await db.run(
      'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, email, name, hashPassword(parsed.data.password), role, now]
    );

    const token = signJwt({ sub: id, email, name, role });
    setSessionCookie(res, token);

    await logActivity({
      action: 'USER_REGISTERED',
      entityType: 'auth',
      entityId: id,
      summary: `Registered reporter account: ${name}`,
      actorName: name,
    });

    res.status(201).json({
      user: { id, email, name, role, createdAt: now },
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Registration failed.',
    });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await db.get<{
      id: string;
      email: string;
      name: string;
      password_hash: string;
      role: 'admin' | 'editor';
      created_at: string;
    }>('SELECT * FROM users WHERE LOWER(email) = ?', [email]);

    if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signJwt({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });
    setSessionCookie(res, token);

    await logActivity({
      action: 'USER_LOGIN',
      entityType: 'auth',
      entityId: user.id,
      summary: `${user.name} signed in to the newsroom`,
      actorName: user.name,
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.created_at,
      },
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Login failed.',
    });
  }
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const user = await db.get<{
    id: string;
    email: string;
    name: string;
    role: 'admin' | 'editor';
    created_at: string;
  }>('SELECT id, email, name, role, created_at FROM users WHERE id = ?', [
    req.user.sub,
  ]);
  if (!user) {
    res.status(401).json({ error: 'User not found' });
    return;
  }
  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.created_at,
    },
  });
});
