import { eq, desc, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import { pinnedRepositories, workflows, workflowRuns } from '../db/schema.js';
import {
  fetchWorkflowFileContent,
  getActiveOctokit,
  getActiveTokenRecord,
} from './github.js';
import { parseWorkflowDispatchYaml } from '../lib/yaml-parser.js';
import { appCache } from '../lib/cache.js';
import { sseHub } from '../lib/sse.js';
import {
  getActivePollIntervalSec,
  getIdlePollIntervalSec,
  getSetting,
} from '../lib/settings-store.js';

let syncInFlight = false;
let pollTimer: NodeJS.Timeout | null = null;

function computeDurationMs(startedAt: string | null, completedAt: string | null): number | null {
  if (!startedAt || !completedAt) {
    return null;
  }
  const start = Date.parse(startedAt);
  const end = Date.parse(completedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return null;
  }
  return end - start;
}

export async function syncRepository(repoId: number, refreshYaml = false): Promise<void> {
  const repo = db
    .select()
    .from(pinnedRepositories)
    .where(eq(pinnedRepositories.id, repoId))
    .get();

  if (!repo || !getActiveTokenRecord()) {
    return;
  }

  const octokit = getActiveOctokit();
  const now = new Date().toISOString();

  // 1. Sync workflows list
  const { data: workflowList } = await octokit.rest.actions.listRepoWorkflows({
    owner: repo.owner,
    repo: repo.name,
    per_page: 100,
  });

  const existingWorkflows = db
    .select()
    .from(workflows)
    .where(eq(workflows.repoId, repo.id))
    .all();
  const existingByGithubId = new Map(existingWorkflows.map((w) => [w.githubWorkflowId, w]));

  const workflowDbIdByGithubId = new Map<number, number>();

  for (const wf of workflowList.workflows) {
    const existing = existingByGithubId.get(wf.id);
    let supportsDispatch = existing?.supportsDispatch ?? false;
    let dispatchInputsJson = existing?.dispatchInputsJson ?? '[]';
    let yamlSha = existing?.yamlSha ?? null;

    const shouldInspectYaml =
      Boolean(wf.path) &&
      wf.path.startsWith('.github/workflows/') &&
      (refreshYaml || !existing || existing.yamlSha === null);

    if (shouldInspectYaml) {
      const fileData = await fetchWorkflowFileContent(
        repo.owner,
        repo.name,
        wf.path,
        repo.defaultBranch
      );
      if (fileData) {
        if (fileData.sha !== yamlSha || !existing) {
          const parsed = parseWorkflowDispatchYaml(fileData.content);
          supportsDispatch = parsed.supportsDispatch;
          dispatchInputsJson = JSON.stringify(parsed.inputs);
          yamlSha = fileData.sha;
        }
      }
    }

    const upserted = db
      .insert(workflows)
      .values({
        githubWorkflowId: wf.id,
        repoId: repo.id,
        name: wf.name,
        path: wf.path,
        state: wf.state,
        htmlUrl: wf.html_url,
        badgeUrl: wf.badge_url ?? null,
        supportsDispatch,
        dispatchInputsJson,
        yamlSha,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: workflows.githubWorkflowId,
        set: {
          name: wf.name,
          path: wf.path,
          state: wf.state,
          htmlUrl: wf.html_url,
          badgeUrl: wf.badge_url ?? null,
          supportsDispatch,
          dispatchInputsJson,
          yamlSha,
          updatedAt: now,
        },
      })
      .returning({ id: workflows.id })
      .get();

    workflowDbIdByGithubId.set(wf.id, upserted.id);
  }

  // 2. Sync recent workflow runs (compact summaries stored in SQLite)
  const { data: runsData } = await octokit.rest.actions.listWorkflowRunsForRepo({
    owner: repo.owner,
    repo: repo.name,
    per_page: 30,
  });

  const latestByWorkflowGithubId = new Map<
    number,
    { status: string; conclusion: string | null; at: string }
  >();

  for (const run of runsData.workflow_runs) {
    const startedAt = run.run_started_at ?? run.created_at ?? null;
    const completedAt = run.status === 'completed' ? run.updated_at : null;
    const durationMs = computeDurationMs(startedAt, completedAt);
    const workflowDbId = workflowDbIdByGithubId.get(run.workflow_id) ?? null;

    db.insert(workflowRuns)
      .values({
        githubRunId: run.id,
        repoId: repo.id,
        workflowId: workflowDbId,
        githubWorkflowId: run.workflow_id,
        workflowName: run.name || 'Unnamed Workflow',
        runNumber: run.run_number,
        event: run.event,
        status: run.status || 'queued',
        conclusion: run.conclusion ?? null,
        headBranch: run.head_branch ?? null,
        headSha: run.head_sha ?? null,
        commitMessage: run.head_commit?.message?.split('\n')[0] ?? null,
        actorLogin: run.actor?.login ?? run.triggering_actor?.login ?? null,
        actorAvatarUrl: run.actor?.avatar_url ?? run.triggering_actor?.avatar_url ?? null,
        htmlUrl: run.html_url,
        startedAt,
        completedAt,
        durationMs,
        createdAt: run.created_at,
        updatedAt: run.updated_at,
      })
      .onConflictDoUpdate({
        target: workflowRuns.githubRunId,
        set: {
          workflowId: workflowDbId,
          workflowName: run.name || 'Unnamed Workflow',
          status: run.status || 'queued',
          conclusion: run.conclusion ?? null,
          headBranch: run.head_branch ?? null,
          headSha: run.head_sha ?? null,
          commitMessage: run.head_commit?.message?.split('\n')[0] ?? null,
          actorLogin: run.actor?.login ?? run.triggering_actor?.login ?? null,
          actorAvatarUrl: run.actor?.avatar_url ?? run.triggering_actor?.avatar_url ?? null,
          startedAt,
          completedAt,
          durationMs,
          updatedAt: run.updated_at,
        },
      })
      .run();

    const prev = latestByWorkflowGithubId.get(run.workflow_id);
    if (!prev || run.created_at > prev.at) {
      latestByWorkflowGithubId.set(run.workflow_id, {
        status: run.status || 'queued',
        conclusion: run.conclusion ?? null,
        at: run.created_at,
      });
    }
  }

  for (const [ghWfId, latest] of latestByWorkflowGithubId.entries()) {
    db.update(workflows)
      .set({
        lastRunStatus: latest.status,
        lastRunConclusion: latest.conclusion,
        lastRunAt: latest.at,
      })
      .where(eq(workflows.githubWorkflowId, ghWfId))
      .run();
  }

  db.update(pinnedRepositories)
    .set({ lastSyncedAt: now })
    .where(eq(pinnedRepositories.id, repo.id))
    .run();

  appCache.invalidatePrefix(`github:jobs:${repo.owner}/${repo.name}:`);
}

export async function syncAllPinnedRepositories(refreshYaml = false): Promise<void> {
  if (syncInFlight || !getActiveTokenRecord()) {
    return;
  }

  syncInFlight = true;
  try {
    const repos = db.select().from(pinnedRepositories).all();
    for (const repo of repos) {
      try {
        await syncRepository(repo.id, refreshYaml);
      } catch (err) {
        console.error(`[Sync] Failed to sync ${repo.fullName}:`, err);
      }
    }

    sseHub.broadcast({
      type: 'sync-completed',
      timestamp: new Date().toISOString(),
    });
  } finally {
    syncInFlight = false;
  }
}

export async function syncActiveRunsOnly(): Promise<void> {
  if (syncInFlight || !getActiveTokenRecord()) {
    return;
  }

  const activeRuns = db
    .select({
      repoId: workflowRuns.repoId,
    })
    .from(workflowRuns)
    .where(inArray(workflowRuns.status, ['queued', 'in_progress', 'waiting', 'requested']))
    .all();

  if (activeRuns.length === 0) {
    return;
  }

  const uniqueRepoIds = [...new Set(activeRuns.map((r) => r.repoId))];
  syncInFlight = true;
  try {
    for (const repoId of uniqueRepoIds) {
      try {
        await syncRepository(repoId, false);
      } catch (err) {
        console.error(`[SmartPoll] Failed repo ${repoId}:`, err);
      }
    }

    sseHub.broadcast({
      type: 'run-updated',
      timestamp: new Date().toISOString(),
    });
  } finally {
    syncInFlight = false;
  }
}

export interface GithubWorkflowRunWebhookPayload {
  action?: string;
  repository?: {
    id: number;
    full_name: string;
    owner?: { login: string };
    name?: string;
  };
  workflow_run?: {
    id: number;
    workflow_id: number;
    name?: string;
    run_number: number;
    event: string;
    status: string;
    conclusion: string | null;
    head_branch: string | null;
    head_sha: string | null;
    head_commit?: { message?: string } | null;
    actor?: { login?: string; avatar_url?: string } | null;
    html_url: string;
    run_started_at?: string | null;
    created_at: string;
    updated_at: string;
  };
}

export function upsertRunFromWebhook(payload: GithubWorkflowRunWebhookPayload): boolean {
  const repoFullName = payload.repository?.full_name;
  const run = payload.workflow_run;
  if (!repoFullName || !run) {
    return false;
  }

  const repo = db
    .select()
    .from(pinnedRepositories)
    .where(eq(pinnedRepositories.fullName, repoFullName))
    .get();

  if (!repo) {
    return false;
  }

  const wf = db
    .select()
    .from(workflows)
    .where(eq(workflows.githubWorkflowId, run.workflow_id))
    .get();

  const startedAt = run.run_started_at ?? run.created_at ?? null;
  const completedAt = run.status === 'completed' ? run.updated_at : null;
  const durationMs = computeDurationMs(startedAt, completedAt);

  db.insert(workflowRuns)
    .values({
      githubRunId: run.id,
      repoId: repo.id,
      workflowId: wf?.id ?? null,
      githubWorkflowId: run.workflow_id,
      workflowName: run.name || wf?.name || 'Unnamed Workflow',
      runNumber: run.run_number,
      event: run.event,
      status: run.status,
      conclusion: run.conclusion ?? null,
      headBranch: run.head_branch ?? null,
      headSha: run.head_sha ?? null,
      commitMessage: run.head_commit?.message?.split('\n')[0] ?? null,
      actorLogin: run.actor?.login ?? null,
      actorAvatarUrl: run.actor?.avatar_url ?? null,
      htmlUrl: run.html_url,
      startedAt,
      completedAt,
      durationMs,
      createdAt: run.created_at,
      updatedAt: run.updated_at,
    })
    .onConflictDoUpdate({
      target: workflowRuns.githubRunId,
      set: {
        status: run.status,
        conclusion: run.conclusion ?? null,
        startedAt,
        completedAt,
        durationMs,
        updatedAt: run.updated_at,
      },
    })
    .run();

  if (wf) {
    const latestRun = db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.githubWorkflowId, run.workflow_id))
      .orderBy(desc(workflowRuns.createdAt))
      .limit(1)
      .get();

    if (latestRun) {
      db.update(workflows)
        .set({
          lastRunStatus: latestRun.status,
          lastRunConclusion: latestRun.conclusion,
          lastRunAt: latestRun.createdAt,
        })
        .where(eq(workflows.id, wf.id))
        .run();
    }
  }

  appCache.invalidatePrefix(`github:jobs:${repo.owner}/${repo.name}:${run.id}`);
  appCache.invalidatePrefix(`github:job-log:${repo.owner}/${repo.name}:`);

  sseHub.broadcast({
    type: 'run-updated',
    repoFullName: repo.fullName,
    githubRunId: run.id,
    status: run.status,
    conclusion: run.conclusion,
    timestamp: new Date().toISOString(),
  });

  return true;
}

function hasActiveRunsInDb(): boolean {
  const row = db
    .select({ id: workflowRuns.id })
    .from(workflowRuns)
    .where(inArray(workflowRuns.status, ['queued', 'in_progress', 'waiting', 'requested']))
    .limit(1)
    .get();
  return Boolean(row);
}

function scheduleNextPoll(): void {
  const hasActive = hasActiveRunsInDb();
  const webhookSecret = getSetting('webhook_secret');
  const webhookActive = Boolean(webhookSecret && webhookSecret.length > 0);

  // If webhook is configured, still keep a light fallback interval for consistency
  const activeSec = getActivePollIntervalSec();
  const idleSec = getIdlePollIntervalSec();
  const delaySec = hasActive ? (webhookActive ? Math.max(activeSec, 20) : activeSec) : idleSec;

  pollTimer = setTimeout(async () => {
    try {
      if (getActiveTokenRecord()) {
        if (hasActiveRunsInDb()) {
          await syncActiveRunsOnly();
        } else if (sseHub.clientCount > 0) {
          await syncAllPinnedRepositories(false);
        }
      }
    } catch (err) {
      console.error('[SmartPoller] Cycle error:', err);
    } finally {
      scheduleNextPoll();
    }
  }, delaySec * 1000);
  pollTimer.unref();
}

export function startSmartPoller(): void {
  if (pollTimer) {
    return;
  }
  scheduleNextPoll();
}

export function stopSmartPoller(): void {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}
