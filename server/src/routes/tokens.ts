import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { GithubTokenSummary } from '@actiondeck/shared';
import { db } from '../db/index.js';
import { githubTokens } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import {
  fetchRateLimit,
  getActiveOctokit,
  getActiveTokenRecord,
  verifyAndSaveToken,
} from '../services/github.js';
import { HttpError } from '../middleware/error-handler.js';

export const tokensRouter = Router();

tokensRouter.use(requireAuth);

tokensRouter.get('/', async (_req, res, next) => {
  try {
    const rows = db
      .select()
      .from(githubTokens)
      .orderBy(desc(githubTokens.isActive), desc(githubTokens.updatedAt))
      .all();

    const tokens: GithubTokenSummary[] = rows.map((r) => ({
      id: r.id,
      label: r.label,
      githubLogin: r.githubLogin,
      githubAvatarUrl: r.githubAvatarUrl,
      tokenType: r.tokenType === 'classic' ? 'classic' : 'fine-grained',
      isActive: r.isActive,
      lastVerifiedAt: r.lastVerifiedAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    let rateLimit = null;
    if (getActiveTokenRecord()) {
      try {
        rateLimit = await fetchRateLimit(false);
      } catch {
        rateLimit = null;
      }
    }

    res.json({ tokens, rateLimit });
  } catch (err) {
    next(err);
  }
});

const saveTokenSchema = z.object({
  label: z.string().trim().min(1).max(64).default('Primary GitHub PAT'),
  token: z.string().trim().min(10, 'Personal Access Token is required'),
});

tokensRouter.post('/', async (req, res, next) => {
  try {
    const body = saveTokenSchema.parse(req.body);
    const saved = await verifyAndSaveToken(body.token, body.label);
    const rateLimit = await fetchRateLimit(true);

    res.status(201).json({
      token: {
        id: saved.id,
        label: saved.label,
        githubLogin: saved.githubLogin,
        githubAvatarUrl: saved.githubAvatarUrl,
        tokenType: saved.tokenType,
        isActive: saved.isActive,
        lastVerifiedAt: saved.lastVerifiedAt,
        createdAt: saved.createdAt,
        updatedAt: saved.updatedAt,
      },
      rateLimit,
    });
  } catch (err) {
    next(err);
  }
});

tokensRouter.post('/test', async (_req, res, next) => {
  try {
    const active = getActiveTokenRecord();
    if (!active) {
      throw new HttpError(400, 'No active GitHub token configured.');
    }

    const octokit = getActiveOctokit();
    const { data } = await octokit.rest.users.getAuthenticated();
    const now = new Date().toISOString();

    db.update(githubTokens)
      .set({
        githubLogin: data.login,
        githubAvatarUrl: data.avatar_url,
        lastVerifiedAt: now,
        updatedAt: now,
      })
      .where(eq(githubTokens.id, active.id))
      .run();

    const rateLimit = await fetchRateLimit(true);

    res.json({
      ok: true,
      githubLogin: data.login,
      githubAvatarUrl: data.avatar_url,
      rateLimit,
    });
  } catch (err) {
    next(err);
  }
});

tokensRouter.delete('/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid token ID.');
    }

    const existing = db.select().from(githubTokens).where(eq(githubTokens.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Token not found.');
    }

    db.delete(githubTokens).where(eq(githubTokens.id, id)).run();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
