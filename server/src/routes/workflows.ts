import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  normalizeRunStatus,
  type WorkflowDispatchInput,
  type WorkflowDto,
  type WorkflowInputsResponse,
} from '@actiondeck/shared';
import { db } from '../db/index.js';
import { pinnedRepositories, workflows, workflowRuns } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import {
  fetchRepoRefsAndEnvironments,
  fetchWorkflowFileContent,
  getActiveOctokit,
} from '../services/github.js';
import { parseWorkflowDispatchYaml } from '../lib/yaml-parser.js';
import { syncRepository } from '../services/sync.js';
import { sseHub } from '../lib/sse.js';
import { HttpError } from '../middleware/error-handler.js';

export const workflowsRouter = Router();

workflowsRouter.use(requireAuth);

function parseInputsJson(raw: string): WorkflowDispatchInput[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WorkflowDispatchInput[]) : [];
  } catch {
    return [];
  }
}

workflowsRouter.get('/', (req, res) => {
  const repoIdParam = typeof req.query.repoId === 'string' ? Number.parseInt(req.query.repoId, 10) : NaN;
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.toLowerCase() : 'all';
  const dispatchableOnly = req.query.dispatchable === 'true';
  const starredOnly = req.query.starred === 'true';
  const sortBy = typeof req.query.sort === 'string' ? req.query.sort : 'recent';

  const rows = db
    .select({
      wf: workflows,
      repoFullName: pinnedRepositories.fullName,
      repoOwner: pinnedRepositories.owner,
      repoName: pinnedRepositories.name,
      defaultBranch: pinnedRepositories.defaultBranch,
    })
    .from(workflows)
    .innerJoin(pinnedRepositories, eq(workflows.repoId, pinnedRepositories.id))
    .all();

  const latestRuns = db
    .select({
      id: workflowRuns.id,
      githubRunId: workflowRuns.githubRunId,
      githubWorkflowId: workflowRuns.githubWorkflowId,
    })
    .from(workflowRuns)
    .orderBy(desc(workflowRuns.createdAt))
    .all();

  const latestRunByWf = new Map<number, { id: number; githubRunId: number }>();
  for (const r of latestRuns) {
    if (!latestRunByWf.has(r.githubWorkflowId)) {
      latestRunByWf.set(r.githubWorkflowId, { id: r.id, githubRunId: r.githubRunId });
    }
  }

  let items: WorkflowDto[] = rows.map((row) => {
    const latest = latestRunByWf.get(row.wf.githubWorkflowId);
    return {
      id: row.wf.id,
      githubWorkflowId: row.wf.githubWorkflowId,
      repoId: row.wf.repoId,
      repoFullName: row.repoFullName,
      repoOwner: row.repoOwner,
      repoName: row.repoName,
      defaultBranch: row.defaultBranch,
      name: row.wf.name,
      path: row.wf.path,
      state: row.wf.state,
      htmlUrl: row.wf.htmlUrl,
      isStarred: row.wf.isStarred,
      supportsDispatch: row.wf.supportsDispatch,
      dispatchInputs: parseInputsJson(row.wf.dispatchInputsJson),
      lastRunId: latest?.id ?? null,
      lastRunGithubId: latest?.githubRunId ?? null,
      lastRunStatus: row.wf.lastRunStatus,
      lastRunConclusion: row.wf.lastRunConclusion,
      lastRunAt: row.wf.lastRunAt,
      updatedAt: row.wf.updatedAt,
    };
  });

  if (Number.isFinite(repoIdParam)) {
    items = items.filter((w) => w.repoId === repoIdParam);
  }
  if (dispatchableOnly) {
    items = items.filter((w) => w.supportsDispatch);
  }
  if (starredOnly) {
    items = items.filter((w) => w.isStarred);
  }
  if (statusFilter !== 'all') {
    items = items.filter(
      (w) => normalizeRunStatus(w.lastRunStatus, w.lastRunConclusion) === statusFilter
    );
  }
  if (search.length > 0) {
    items = items.filter(
      (w) =>
        w.name.toLowerCase().includes(search) ||
        w.repoFullName.toLowerCase().includes(search) ||
        w.path.toLowerCase().includes(search)
    );
  }

  const statusWeight: Record<string, number> = {
    in_progress: 0,
    failed: 1,
    success: 2,
    cancelled: 3,
    idle: 4,
  };

  items.sort((a, b) => {
    const starDiff = Number(b.isStarred) - Number(a.isStarred);
    if (starDiff !== 0) {
      return starDiff;
    }

    if (sortBy === 'name') {
      return a.name.localeCompare(b.name);
    }
    if (sortBy === 'repo') {
      return a.repoFullName.localeCompare(b.repoFullName) || a.name.localeCompare(b.name);
    }
    if (sortBy === 'status') {
      const aNorm = normalizeRunStatus(a.lastRunStatus, a.lastRunConclusion);
      const bNorm = normalizeRunStatus(b.lastRunStatus, b.lastRunConclusion);
      return (
        (statusWeight[aNorm] ?? 9) - (statusWeight[bNorm] ?? 9) ||
        a.name.localeCompare(b.name)
      );
    }

    const aTime = a.lastRunAt ? Date.parse(a.lastRunAt) : 0;
    const bTime = b.lastRunAt ? Date.parse(b.lastRunAt) : 0;
    return bTime - aTime || a.name.localeCompare(b.name);
  });

  res.json({ workflows: items });
});

const toggleStarSchema = z
  .object({
    starred: z.boolean().optional(),
  })
  .optional();

workflowsRouter.patch('/:id/star', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid workflow ID.');
    }

    const existing = db.select().from(workflows).where(eq(workflows.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Workflow not found.');
    }

    const parsedBody = toggleStarSchema.parse(req.body);
    const nextStarred =
      parsedBody?.starred !== undefined ? parsedBody.starred : !existing.isStarred;

    db.update(workflows)
      .set({ isStarred: nextStarred })
      .where(eq(workflows.id, id))
      .run();

    res.json({
      id: existing.id,
      isStarred: nextStarred,
    });
  } catch (err) {
    next(err);
  }
});

workflowsRouter.get('/:id/inputs', async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid workflow ID.');
    }

    const row = db
      .select({
        wf: workflows,
        repo: pinnedRepositories,
      })
      .from(workflows)
      .innerJoin(pinnedRepositories, eq(workflows.repoId, pinnedRepositories.id))
      .where(eq(workflows.id, id))
      .get();

    if (!row) {
      throw new HttpError(404, 'Workflow not found.');
    }

    const refParam = typeof req.query.ref === 'string' && req.query.ref.trim()
      ? req.query.ref.trim()
      : row.repo.defaultBranch;

    const [fileData, refsData] = await Promise.all([
      fetchWorkflowFileContent(row.repo.owner, row.repo.name, row.wf.path, refParam),
      fetchRepoRefsAndEnvironments(row.repo.owner, row.repo.name, row.repo.defaultBranch),
    ]);

    let supportsDispatch = row.wf.supportsDispatch;
    let inputs = parseInputsJson(row.wf.dispatchInputsJson);

    if (fileData) {
      const parsed = parseWorkflowDispatchYaml(fileData.content);
      supportsDispatch = parsed.supportsDispatch;
      inputs = parsed.inputs;

      if (refParam === row.repo.defaultBranch) {
        db.update(workflows)
          .set({
            supportsDispatch,
            dispatchInputsJson: JSON.stringify(inputs),
            yamlSha: fileData.sha,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(workflows.id, row.wf.id))
          .run();
      }
    }

    const payload: WorkflowInputsResponse = {
      workflowId: row.wf.id,
      supportsDispatch,
      inputs,
      refs: {
        branches: refsData.branches,
        tags: refsData.tags,
        defaultBranch: row.repo.defaultBranch,
      },
      environments: refsData.environments,
    };

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

const dispatchSchema = z.object({
  ref: z.string().trim().min(1, 'Branch or tag ref is required'),
  inputs: z.record(z.union([z.string(), z.boolean(), z.number()])).optional(),
});

workflowsRouter.post('/:id/dispatch', async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      throw new HttpError(400, 'Invalid workflow ID.');
    }

    const body = dispatchSchema.parse(req.body);
    const row = db
      .select({
        wf: workflows,
        repo: pinnedRepositories,
      })
      .from(workflows)
      .innerJoin(pinnedRepositories, eq(workflows.repoId, pinnedRepositories.id))
      .where(eq(workflows.id, id))
      .get();

    if (!row) {
      throw new HttpError(404, 'Workflow not found.');
    }

    if (!row.wf.supportsDispatch) {
      throw new HttpError(
        400,
        'This workflow does not define a workflow_dispatch trigger.'
      );
    }

    const stringInputs: Record<string, string> = {};
    if (body.inputs) {
      for (const [k, v] of Object.entries(body.inputs)) {
        if (v !== undefined && v !== null && String(v) !== '') {
          stringInputs[k] = String(v);
        }
      }
    }

    const octokit = getActiveOctokit();
    await octokit.rest.actions.createWorkflowDispatch({
      owner: row.repo.owner,
      repo: row.repo.name,
      workflow_id: row.wf.githubWorkflowId,
      ref: body.ref,
      inputs: Object.keys(stringInputs).length > 0 ? stringInputs : undefined,
    });

    // Broadcast immediate notification and trigger delayed sync to pick up the queued run
    sseHub.broadcast({
      type: 'run-updated',
      repoFullName: row.repo.fullName,
      status: 'queued',
      timestamp: new Date().toISOString(),
    });

    setTimeout(() => {
      syncRepository(row.repo.id, false)
        .then(() => {
          sseHub.broadcast({
            type: 'run-updated',
            repoFullName: row.repo.fullName,
            timestamp: new Date().toISOString(),
          });
        })
        .catch(() => {
          // Handled by smart poller
        });
    }, 2500);

    res.status(202).json({
      ok: true,
      message: `Workflow "${row.wf.name}" dispatched on ${body.ref}.`,
    });
  } catch (err) {
    next(err);
  }
});
