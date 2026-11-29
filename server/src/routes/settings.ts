import fs from 'node:fs';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AppSettingsDto } from '@actiondeck/shared';
import { db } from '../db/index.js';
import { pinnedRepositories, users, workflowRuns } from '../db/schema.js';
import { env } from '../config/env.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  getActivePollIntervalSec,
  getIdlePollIntervalSec,
  getSetting,
  setSetting,
} from '../lib/settings-store.js';
import { fetchRateLimit, getActiveTokenRecord } from '../services/github.js';
import { HttpError } from '../middleware/error-handler.js';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);

settingsRouter.get('/', async (_req, res, next) => {
  try {
    let rateLimit = null;
    if (getActiveTokenRecord()) {
      try {
        rateLimit = await fetchRateLimit(false);
      } catch {
        rateLimit = null;
      }
    }

    const pinnedCountRow = db
      .select({ count: sql<number>`count(*)` })
      .from(pinnedRepositories)
      .get();
    const runsCountRow = db
      .select({ count: sql<number>`count(*)` })
      .from(workflowRuns)
      .get();

    let dbSizeBytes = 0;
    try {
      dbSizeBytes = fs.statSync(env.dbPath).size;
    } catch {
      dbSizeBytes = 0;
    }

    const payload: AppSettingsDto = {
      activePollIntervalSec: getActivePollIntervalSec(),
      idlePollIntervalSec: getIdlePollIntervalSec(),
      webhookConfigured: Boolean(getSetting('webhook_secret')),
      rateLimit,
      pinnedRepoCount: pinnedCountRow?.count ?? 0,
      totalStoredRuns: runsCountRow?.count ?? 0,
      dbSizeBytes,
    };

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

settingsRouter.get('/rate-limit', async (req, res, next) => {
  try {
    const force = req.query.refresh === 'true';
    const rateLimit = await fetchRateLimit(force);
    res.json({ rateLimit });
  } catch (err) {
    next(err);
  }
});

const updateSettingsSchema = z.object({
  activePollIntervalSec: z.number().int().min(5).max(120).optional(),
  idlePollIntervalSec: z.number().int().min(15).max(600).optional(),
});

settingsRouter.patch('/', (req, res, next) => {
  try {
    const body = updateSettingsSchema.parse(req.body);
    if (body.activePollIntervalSec !== undefined) {
      setSetting('active_poll_interval_sec', String(body.activePollIntervalSec), false);
    }
    if (body.idlePollIntervalSec !== undefined) {
      setSetting('idle_poll_interval_sec', String(body.idlePollIntervalSec), false);
    }

    res.json({
      ok: true,
      activePollIntervalSec: getActivePollIntervalSec(),
      idlePollIntervalSec: getIdlePollIntervalSec(),
    });
  } catch (err) {
    next(err);
  }
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

settingsRouter.post('/change-password', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = changePasswordSchema.parse(req.body);
    const userId = req.authUser?.id;
    if (!userId) {
      throw new HttpError(401, 'Authentication required');
    }

    const user = db.select().from(users).where(eq(users.id, userId)).get();
    if (!user) {
      throw new HttpError(404, 'User not found');
    }

    const valid = await bcrypt.compare(body.currentPassword, user.passwordHash);
    if (!valid) {
      throw new HttpError(401, 'Current password is incorrect.');
    }

    const passwordHash = await bcrypt.hash(body.newPassword, 12);
    db.update(users)
      .set({
        passwordHash,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, userId))
      .run();

    res.json({ ok: true, message: 'Admin password updated successfully.' });
  } catch (err) {
    next(err);
  }
});
