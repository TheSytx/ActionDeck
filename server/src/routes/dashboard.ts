import { Router } from 'express';
import { desc, eq, inArray } from 'drizzle-orm';
import {
  normalizeRunStatus,
  type DashboardSummaryDto,
  type PinnedRepositoryDto,
  type WorkflowRunDto,
} from '@actiondeck/shared';
import { db } from '../db/index.js';
import { pinnedRepositories, workflows, workflowRuns } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);

dashboardRouter.get('/summary', (_req, res) => {
  const repos = db
    .select()
    .from(pinnedRepositories)
    .orderBy(desc(pinnedRepositories.createdAt))
    .all();

  const allWorkflows = db.select().from(workflows).all();

  const recentRunsRaw = db
    .select({
      run: workflowRuns,
      repoFullName: pinnedRepositories.fullName,
      repoOwner: pinnedRepositories.owner,
      repoName: pinnedRepositories.name,
    })
    .from(workflowRuns)
    .innerJoin(pinnedRepositories, eq(workflowRuns.repoId, pinnedRepositories.id))
    .orderBy(desc(workflowRuns.createdAt))
    .limit(20)
    .all();

  const activeRunsRaw = db
    .select({
      run: workflowRuns,
      repoFullName: pinnedRepositories.fullName,
      repoOwner: pinnedRepositories.owner,
      repoName: pinnedRepositories.name,
    })
    .from(workflowRuns)
    .innerJoin(pinnedRepositories, eq(workflowRuns.repoId, pinnedRepositories.id))
    .where(inArray(workflowRuns.status, ['queued', 'in_progress', 'waiting', 'requested']))
    .orderBy(desc(workflowRuns.createdAt))
    .all();

  const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const runs24h = db
    .select({
      status: workflowRuns.status,
      conclusion: workflowRuns.conclusion,
      createdAt: workflowRuns.createdAt,
    })
    .from(workflowRuns)
    .all()
    .filter((r) => r.createdAt >= cutoff24h);

  let completed24h = 0;
  let success24h = 0;
  for (const r of runs24h) {
    const norm = normalizeRunStatus(r.status, r.conclusion);
    if (norm === 'success' || norm === 'failed' || norm === 'cancelled') {
      completed24h++;
      if (norm === 'success') {
        success24h++;
      }
    }
  }

  const mapRun = (item: (typeof recentRunsRaw)[number]): WorkflowRunDto => ({
    ...item.run,
    repoFullName: item.repoFullName,
    repoOwner: item.repoOwner,
    repoName: item.repoName,
  });

  const wfCountByRepo = new Map<number, number>();
  for (const wf of allWorkflows) {
    wfCountByRepo.set(wf.repoId, (wfCountByRepo.get(wf.repoId) ?? 0) + 1);
  }

  const activeCountByRepo = new Map<number, number>();
  for (const item of activeRunsRaw) {
    activeCountByRepo.set(
      item.run.repoId,
      (activeCountByRepo.get(item.run.repoId) ?? 0) + 1
    );
  }

  const latestRunByRepo = new Map<
    number,
    { status: string; conclusion: string | null; at: string }
  >();
  for (const item of recentRunsRaw) {
    if (!latestRunByRepo.has(item.run.repoId)) {
      latestRunByRepo.set(item.run.repoId, {
        status: item.run.status,
        conclusion: item.run.conclusion,
        at: item.run.createdAt,
      });
    }
  }

  const pinnedRepos: PinnedRepositoryDto[] = repos.map((repo) => {
    const latest = latestRunByRepo.get(repo.id);
    return {
      ...repo,
      workflowCount: wfCountByRepo.get(repo.id) ?? 0,
      activeRunCount: activeCountByRepo.get(repo.id) ?? 0,
      lastRunStatus: latest?.status ?? null,
      lastRunConclusion: latest?.conclusion ?? null,
      lastRunAt: latest?.at ?? null,
    };
  });

  const payload: DashboardSummaryDto = {
    pinnedRepoCount: repos.length,
    workflowCount: allWorkflows.length,
    activeRunCount: activeRunsRaw.length,
    successRate24h:
      completed24h > 0 ? Math.round((success24h / completed24h) * 1000) / 10 : 100,
    runsLast24h: runs24h.length,
    activeRuns: activeRunsRaw.map(mapRun),
    recentRuns: recentRunsRaw.slice(0, 12).map(mapRun),
    pinnedRepos,
  };

  res.json(payload);
});
