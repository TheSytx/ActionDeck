import { Router } from 'express';
import { desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { PinnedRepositoryDto } from '@actiondeck/shared';
import { db } from '../db/index.js';
import { pinnedRepositories, workflows, workflowRuns } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import { browseGithubRepositories } from '../services/github.js';
import { syncAllPinnedRepositories, syncRepository } from '../services/sync.js';
import { appCache } from '../lib/cache.js';
import { HttpError } from '../middleware/error-handler.js';

export const repositoriesRouter = Router();

repositoriesRouter.use(requireAuth);

repositoriesRouter.get('/', (_req, res) => {
  const repos = db
    .select()
    .from(pinnedRepositories)
    .orderBy(desc(pinnedRepositories.createdAt))
    .all();

  const allWorkflows = db.select({ repoId: workflows.repoId }).from(workflows).all();
  const activeRuns = db
    .select({ repoId: workflowRuns.repoId })
    .from(workflowRuns)
    .where(inArray(workflowRuns.status, ['queued', 'in_progress', 'waiting', 'requested']))
    .all();
  const latestRuns = db
    .select({
      repoId: workflowRuns.repoId,
      status: workflowRuns.status,
      conclusion: workflowRuns.conclusion,
      createdAt: workflowRuns.createdAt,
    })
    .from(workflowRuns)
    .orderBy(desc(workflowRuns.createdAt))
    .all();

  const wfCountMap = new Map<number, number>();
  for (const w of allWorkflows) {
    wfCountMap.set(w.repoId, (wfCountMap.get(w.repoId) ?? 0) + 1);
  }

  const activeCountMap = new Map<number, number>();
  for (const r of activeRuns) {
    activeCountMap.set(r.repoId, (activeCountMap.get(r.repoId) ?? 0) + 1);
  }

  const latestMap = new Map<number, { status: string; conclusion: string | null; at: string }>();
  for (const r of latestRuns) {
    if (!latestMap.has(r.repoId)) {
      latestMap.set(r.repoId, {
        status: r.status,
        conclusion: r.conclusion,
        at: r.createdAt,
      });
    }
  }

  const result: PinnedRepositoryDto[] = repos.map((repo) => {
    const latest = latestMap.get(repo.id);
    return {
      ...repo,
      workflowCount: wfCountMap.get(repo.id) ?? 0,
      activeRunCount: activeCountMap.get(repo.id) ?? 0,
      lastRunStatus: latest?.status ?? null,
      lastRunConclusion: latest?.conclusion ?? null,
      lastRunAt: latest?.at ?? null,
    };
  });

  res.json({ repositories: result });
});

repositoriesRouter.get('/github-browse', async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const visibilityRaw = typeof req.query.visibility === 'string' ? req.query.visibility : 'all';
    const visibility =
      visibilityRaw === 'public' || visibilityRaw === 'private' ? visibilityRaw : 'all';
    const forceRefresh = req.query.refresh === 'true';

    const repos = await browseGithubRepositories(search, visibility, forceRefresh);
    res.json({ repositories: repos });
  } catch (err) {
    next(err);
  }
});

const pinRepoSchema = z.object({
  githubRepoId: z.number().int().positive(),
  owner: z.string().trim().min(1),
  name: z.string().trim().min(1),
  fullName: z.string().trim().min(3),
  description: z.string().nullable().optional(),
  defaultBranch: z.string().trim().min(1).default('main'),
  isPrivate: z.boolean().default(false),
  htmlUrl: z.string().url(),
});

repositoriesRouter.post('/pin', async (req, res, next) => {
  try {
    const body = pinRepoSchema.parse(req.body);
    const now = new Date().toISOString();

    const existing = db
      .select()
      .from(pinnedRepositories)
      .where(eq(pinnedRepositories.githubRepoId, body.githubRepoId))
      .get();

    if (existing) {
      res.json({ repository: existing });
      return;
    }

    const inserted = db
      .insert(pinnedRepositories)
      .values({
        githubRepoId: body.githubRepoId,
        owner: body.owner,
        name: body.name,
        fullName: body.fullName,
        description: body.description ?? null,
        defaultBranch: body.defaultBranch,
        isPrivate: body.isPrivate,
        htmlUrl: body.htmlUrl,
        lastSyncedAt: null,
        createdAt: now,
      })
      .returning()
      .get();

    // Immediately sync workflows and runs for the newly pinned repository
    try {
      await syncRepository(inserted.id, true);
    } catch (syncErr) {
      console.warn(`[Pin] Initial sync failed for ${inserted.fullName}:`, syncErr);
    }

    const updated = db
      .select()
      .from(pinnedRepositories)
      .where(eq(pinnedRepositories.id, inserted.id))
      .get();

    res.status(201).json({ repository: updated ?? inserted });
  } catch (err) {
    next(err);
  }
});

repositoriesRouter.delete('/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid repository ID.');
    }

    const existing = db
      .select()
      .from(pinnedRepositories)
      .where(eq(pinnedRepositories.id, id))
      .get();

    if (!existing) {
      throw new HttpError(404, 'Pinned repository not found.');
    }

    db.delete(pinnedRepositories).where(eq(pinnedRepositories.id, id)).run();
    appCache.invalidatePrefix(`github:refs:${existing.owner}/${existing.name}`);
    appCache.invalidatePrefix(`github:jobs:${existing.owner}/${existing.name}:`);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

repositoriesRouter.post('/:id/sync', async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid repository ID.');
    }

    const existing = db
      .select()
      .from(pinnedRepositories)
      .where(eq(pinnedRepositories.id, id))
      .get();
    if (!existing) {
      throw new HttpError(404, 'Pinned repository not found.');
    }

    await syncRepository(id, req.query.refreshYaml === 'true');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

repositoriesRouter.post('/sync-all', async (req, res, next) => {
  try {
    await syncAllPinnedRepositories(req.query.refreshYaml === 'true');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
