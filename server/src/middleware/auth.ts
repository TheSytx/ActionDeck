import type { Request, Response, NextFunction } from 'express';
import { eq, gt, and } from 'drizzle-orm';
import { db } from '../db/index.js';
import { sessions, users } from '../db/schema.js';
import { verifySignedSessionToken } from '../lib/crypto.js';

export const SESSION_COOKIE_NAME = 'actiondeck_session';

export interface AuthenticatedRequest extends Request {
  authUser?: {
    id: number;
    username: string;
    sessionId: string;
  };
}

export function resolveSessionUser(
  req: Request
): { id: number; username: string; sessionId: string } | null {
  const cookieVal = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieVal !== 'string' || cookieVal.length === 0) {
    return null;
  }

  const sessionId = verifySignedSessionToken(cookieVal);
  if (!sessionId) {
    return null;
  }

  const nowIso = new Date().toISOString();
  const row = db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      username: users.username,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, nowIso)))
    .get();

  if (!row) {
    return null;
  }

  return {
    id: row.userId,
    username: row.username,
    sessionId: row.sessionId,
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = resolveSessionUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  req.authUser = user;
  next();
}
