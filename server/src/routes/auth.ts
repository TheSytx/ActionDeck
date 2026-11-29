import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthStatusResponse } from '@actiondeck/shared';
import { db } from '../db/index.js';
import { sessions, users } from '../db/schema.js';
import { env } from '../config/env.js';
import { generateRandomHex, signSessionToken } from '../lib/crypto.js';
import { resolveSessionUser, SESSION_COOKIE_NAME } from '../middleware/auth.js';
import { getActiveTokenRecord, verifyAndSaveToken } from '../services/github.js';
import { HttpError } from '../middleware/error-handler.js';

export const authRouter = Router();

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

function createSessionCookie(userId: number, res: import('express').Response): void {
  const sessionId = generateRandomHex(32);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  db.insert(sessions)
    .values({
      id: sessionId,
      userId,
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString(),
    })
    .run();

  const signedToken = signSessionToken(sessionId);
  res.cookie(SESSION_COOKIE_NAME, signedToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    expires: expiresAt,
    path: '/',
  });
}

authRouter.get('/status', (req, res) => {
  const existingUser = db.select({ id: users.id }).from(users).limit(1).get();
  const needsSetup = !existingUser;
  const sessionUser = needsSetup ? null : resolveSessionUser(req);
  const hasGithubToken = Boolean(getActiveTokenRecord());

  const payload: AuthStatusResponse = {
    needsSetup,
    authenticated: Boolean(sessionUser),
    user: sessionUser ? { id: sessionUser.id, username: sessionUser.username } : null,
    hasGithubToken,
  };

  res.json(payload);
});

const setupSchema = z.object({
  username: z.string().trim().min(2).max(40).default('admin'),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  githubToken: z.string().trim().min(10, 'A valid GitHub Personal Access Token is required'),
  tokenLabel: z.string().trim().min(1).max(64).default('Primary GitHub PAT'),
});

authRouter.post('/setup', async (req, res, next) => {
  try {
    const existingUser = db.select({ id: users.id }).from(users).limit(1).get();
    if (existingUser) {
      throw new HttpError(409, 'Initial setup has already been completed.');
    }

    const body = setupSchema.parse(req.body);

    // Verify GitHub token first so setup fails cleanly if PAT is invalid
    await verifyAndSaveToken(body.githubToken, body.tokenLabel);

    const now = new Date().toISOString();
    const passwordHash = await bcrypt.hash(body.password, 12);

    const created = db
      .insert(users)
      .values({
        username: body.username,
        passwordHash,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: users.id, username: users.username })
      .get();

    createSessionCookie(created.id, res);
    res.status(201).json({
      user: created,
      hasGithubToken: true,
    });
  } catch (err) {
    next(err);
  }
});

const loginSchema = z.object({
  username: z.string().trim().min(1).default('admin'),
  password: z.string().min(1, 'Password is required'),
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const user = db.select().from(users).where(eq(users.username, body.username)).get();

    if (!user) {
      throw new HttpError(401, 'Invalid username or password.');
    }

    const matches = await bcrypt.compare(body.password, user.passwordHash);
    if (!matches) {
      throw new HttpError(401, 'Invalid username or password.');
    }

    createSessionCookie(user.id, res);
    res.json({
      user: { id: user.id, username: user.username },
      hasGithubToken: Boolean(getActiveTokenRecord()),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (req, res) => {
  const sessionUser = resolveSessionUser(req);
  if (sessionUser) {
    db.delete(sessions).where(eq(sessions.id, sessionUser.sessionId)).run();
  }

  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});
