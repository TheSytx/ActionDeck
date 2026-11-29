import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { normalizeRunStatus, type WorkflowRunDto } from '@actiondeck/shared';
import { db } from '../db/index.js';
import { pinnedRepositories, workflowRuns } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import { fetchJobLogs, fetchRunJobs, getActiveOctokit } from '../services/github.js';
import { syncRepository } from '../services/sync.js';
import { appCache } from '../lib/cache.js';
import { sseHub } from '../lib/sse.js';
import { HttpError } from '../middleware/error-handler.js';

export const runsRouter = Router();

runsRouter.use(requireAuth);

function findRunWithRepo(id: number) {
  return db
    .select({
      run: workflowRuns,
      repo: pinnedRepositories,
    })
    .from(workflowRuns)
    .innerJoin(pinnedRepositories, eq(workflowRuns.repoId, pinnedRepositories.id))
    .where(eq(workflowRuns.id, id))
    .get();
}

runsRouter.get('/', (req, res) => {
  const repoIdParam = typeof req.query.repoId === 'string' ? Number.parseInt(req.query.repoId, 10) : NaN;
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.toLowerCase() : 'all';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const limitParam = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 100;
  const limit = Number.isFinite(limitParam) && limitParam > 0 && limitParam <= 250 ? limitParam : 100;

  const rows = db
    .select({
      run: workflowRuns,
      repoFullName: pinnedRepositories.fullName,
      repoOwner: pinnedRepositories.owner,
      repoName: pinnedRepositories.name,
    })
    .from(workflowRuns)
    .innerJoin(pinnedRepositories, eq(workflowRuns.repoId, pinnedRepositories.id))
    .orderBy(desc(workflowRuns.createdAt))
    .limit(limit * 2)
    .all();

  let items: WorkflowRunDto[] = rows.map((item) => ({
    ...item.run,
    repoFullName: item.repoFullName,
    repoOwner: item.repoOwner,
    repoName: item.repoName,
  }));

  if (Number.isFinite(repoIdParam)) {
    items = items.filter((r) => r.repoId === repoIdParam);
  }
  if (statusFilter !== 'all') {
    items = items.filter((r) => normalizeRunStatus(r.status, r.conclusion) === statusFilter);
  }
  if (search.length > 0) {
    items = items.filter(
      (r) =>
        r.workflowName.toLowerCase().includes(search) ||
        r.repoFullName.toLowerCase().includes(search) ||
        (r.headBranch?.toLowerCase().includes(search) ?? false) ||
        (r.commitMessage?.toLowerCase().includes(search) ?? false) ||
        (r.headSha?.toLowerCase().includes(search) ?? false) ||
        (r.actorLogin?.toLowerCase().includes(search) ?? false)
    );
  }

  res.json({ runs: items.slice(0, limit) });
});

runsRouter.get('/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid run ID.');
    }

    const record = findRunWithRepo(id);
    if (!record) {
      throw new HttpError(404, 'Workflow run not found.');
    }

    const dto: WorkflowRunDto = {
      ...record.run,
      repoFullName: record.repo.fullName,
      repoOwner: record.repo.owner,
      repoName: record.repo.name,
    };

    res.json({ run: dto });
  } catch (err) {
    next(err);
  }
});

runsRouter.get('/:id/jobs', async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid run ID.');
    }

    const record = findRunWithRepo(id);
    if (!record) {
      throw new HttpError(404, 'Workflow run not found.');
    }

    const forceRefresh = req.query.refresh === 'true';
    const jobs = await fetchRunJobs(
      record.repo.owner,
      record.repo.name,
      record.run.githubRunId,
      forceRefresh
    );

    res.json({ jobs });
  } catch (err) {
    next(err);
  }
});

runsRouter.get('/:id/jobs/:jobId/logs', async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const jobId = Number.parseInt(req.params.jobId, 10);
    if (!Number.isFinite(id) || !Number.isFinite(jobId)) {
      throw new HttpError(400, 'Invalid run or job ID.');
    }

    const record = findRunWithRepo(id);
    if (!record) {
      throw new HttpError(404, 'Workflow run not found.');
    }

    const jobName = typeof req.query.jobName === 'string' ? req.query.jobName : `Job #${jobId}`;
    const logs = await fetchJobLogs(record.repo.owner, record.repo.name, jobId, jobName);
    res.json(logs);
  } catch (err) {
    next(err);
  }
});

runsRouter.post('/:id/re-run', async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid run ID.');
    }

    const record = findRunWithRepo(id);
    if (!record) {
      throw new HttpError(404, 'Workflow run not found.');
    }

    const octokit = getActiveOctokit();
    await octokit.rest.actions.reRunWorkflow({
      owner: record.repo.owner,
      repo: record.repo.name,
      run_id: record.run.githubRunId,
    });

    appCache.invalidatePrefix(`github:jobs:${record.repo.owner}/${record.repo.name}:${record.run.githubRunId}`);

    db.update(workflowRuns)
      .set({ status: 'queued', conclusion: null, updatedAt: new Date().toISOString() })
      .where(eq(workflowRuns.id, id))
      .run();

    sseHub.broadcast({
      type: 'run-updated',
      repoFullName: record.repo.fullName,
      githubRunId: record.run.githubRunId,
      status: 'queued',
      conclusion: null,
      timestamp: new Date().toISOString(),
    });

    setTimeout(() => {
      syncRepository(record.repo.id, false).catch(() => {});
    }, 2000);

    res.json({ ok: true, message: 'Re-run requested for all jobs.' });
  } catch (err) {
    next(err);
  }
});

runsRouter.post('/:id/re-run-failed', async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid run ID.');
    }

    const record = findRunWithRepo(id);
    if (!record) {
      throw new HttpError(404, 'Workflow run not found.');
    }

    const octokit = getActiveOctokit();
    await octokit.rest.actions.reRunWorkflowFailedJobs({
      owner: record.repo.owner,
      repo: record.repo.name,
      run_id: record.run.githubRunId,
    });

    appCache.invalidatePrefix(`github:jobs:${record.repo.owner}/${record.repo.name}:${record.run.githubRunId}`);

    db.update(workflowRuns)
      .set({ status: 'queued', conclusion: null, updatedAt: new Date().toISOString() })
      .where(eq(workflowRuns.id, id))
      .run();

    sseHub.broadcast({
      type: 'run-updated',
      repoFullName: record.repo.fullName,
      githubRunId: record.run.githubRunId,
      status: 'queued',
      conclusion: null,
      timestamp: new Date().toISOString(),
    });

    setTimeout(() => {
      syncRepository(record.repo.id, false).catch(() => {});
    }, 2000);

    res.json({ ok: true, message: 'Re-run requested for failed jobs.' });
  } catch (err) {
    next(err);
  }
});

runsRouter.post('/:id/cancel', async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid run ID.');
    }

    const record = findRunWithRepo(id);
    if (!record) {
      throw new HttpError(404, 'Workflow run not found.');
    }

    const octokit = getActiveOctokit();
    await octokit.rest.actions.cancelWorkflowRun({
      owner: record.repo.owner,
      repo: record.repo.name,
      run_id: record.run.githubRunId,
    });

    appCache.invalidatePrefix(`github:jobs:${record.repo.owner}/${record.repo.name}:${record.run.githubRunId}`);

    sseHub.broadcast({
      type: 'run-updated',
      repoFullName: record.repo.fullName,
      githubRunId: record.run.githubRunId,
      status: 'completed',
      conclusion: 'cancelled',
      timestamp: new Date().toISOString(),
    });

    setTimeout(() => {
      syncRepository(record.repo.id, false).catch(() => {});
    }, 2000);

    res.json({ ok: true, message: 'Cancellation requested.' });
  } catch (err) {
    next(err);
  }
});
