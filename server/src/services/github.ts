import { Octokit } from '@octokit/rest';
import { eq, desc } from 'drizzle-orm';
import type {
  GithubBrowseRepo,
  JobLogResponse,
  RateLimitInfo,
  WorkflowJobDto,
} from '@actiondeck/shared';
import { db } from '../db/index.js';
import { githubTokens, pinnedRepositories } from '../db/schema.js';
import { decryptSecret, encryptSecret } from '../lib/crypto.js';
import { appCache } from '../lib/cache.js';
import { HttpError } from '../middleware/error-handler.js';

let latestRateLimit: RateLimitInfo | null = null;

function detectTokenType(token: string): 'fine-grained' | 'classic' {
  return token.startsWith('github_pat_') ? 'fine-grained' : 'classic';
}

function updateRateLimitFromHeaders(headers: Record<string, unknown> | undefined): void {
  if (!headers) {
    return;
  }
  const limit = Number(headers['x-ratelimit-limit']);
  const remaining = Number(headers['x-ratelimit-remaining']);
  const used = Number(headers['x-ratelimit-used']);
  const reset = Number(headers['x-ratelimit-reset']);

  if (Number.isFinite(limit) && limit > 0 && Number.isFinite(remaining)) {
    latestRateLimit = {
      limit,
      remaining,
      used: Number.isFinite(used) ? used : limit - remaining,
      resetAt: Number.isFinite(reset) ? new Date(reset * 1000).toISOString() : new Date().toISOString(),
      percentageRemaining: Math.round((remaining / limit) * 100),
    };
  }
}

export function createOctokit(token: string): Octokit {
  const octokit = new Octokit({
    auth: token,
    userAgent: 'ActionDeck/1.0.0',
  });

  octokit.hook.after('request', (response) => {
    updateRateLimitFromHeaders(response.headers as Record<string, unknown>);
  });

  return octokit;
}

export function getActiveTokenRecord() {
  return db
    .select()
    .from(githubTokens)
    .where(eq(githubTokens.isActive, true))
    .orderBy(desc(githubTokens.id))
    .get();
}

export function getActiveOctokit(): Octokit {
  const record = getActiveTokenRecord();
  if (!record) {
    throw new HttpError(400, 'No active GitHub Personal Access Token configured.');
  }

  const token = decryptSecret({
    encrypted: record.encryptedToken,
    iv: record.iv,
    authTag: record.authTag,
  });

  return createOctokit(token);
}

export async function verifyAndSaveToken(rawToken: string, label = 'Primary GitHub PAT') {
  const token = rawToken.trim();
  if (!token) {
    throw new HttpError(400, 'GitHub Personal Access Token is required.');
  }

  const octokit = createOctokit(token);
  let userData: { login: string; avatar_url: string };
  try {
    const response = await octokit.rest.users.getAuthenticated();
    userData = {
      login: response.data.login,
      avatar_url: response.data.avatar_url,
    };
  } catch {
    throw new HttpError(401, 'Failed to authenticate with GitHub. Verify that the PAT is valid.');
  }

  const encrypted = encryptSecret(token);
  const now = new Date().toISOString();
  const tokenType = detectTokenType(token);

  db.update(githubTokens)
    .set({ isActive: false, updatedAt: now })
    .where(eq(githubTokens.isActive, true))
    .run();

  const inserted = db
    .insert(githubTokens)
    .values({
      label,
      encryptedToken: encrypted.encrypted,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      githubLogin: userData.login,
      githubAvatarUrl: userData.avatar_url,
      tokenType,
      isActive: true,
      lastVerifiedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();

  appCache.clear();
  return inserted;
}

export async function fetchRateLimit(forceRefresh = false): Promise<RateLimitInfo | null> {
  if (!forceRefresh && latestRateLimit) {
    return latestRateLimit;
  }

  const record = getActiveTokenRecord();
  if (!record) {
    return null;
  }

  const cacheKey = 'github:rate-limit';
  if (!forceRefresh) {
    const cached = appCache.get<RateLimitInfo>(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const octokit = getActiveOctokit();
  const { data } = await octokit.rest.rateLimit.get();
  const core = data.resources.core;
  const info: RateLimitInfo = {
    limit: core.limit,
    remaining: core.remaining,
    used: core.used,
    resetAt: new Date(core.reset * 1000).toISOString(),
    percentageRemaining: core.limit > 0 ? Math.round((core.remaining / core.limit) * 100) : 0,
  };

  latestRateLimit = info;
  appCache.set(cacheKey, info, 30_000);
  return info;
}

export async function browseGithubRepositories(
  search = '',
  visibility: 'all' | 'public' | 'private' = 'all',
  forceRefresh = false
): Promise<GithubBrowseRepo[]> {
  const cacheKey = 'github:repos:all';
  let repos = forceRefresh ? undefined : appCache.get<GithubBrowseRepo[]>(cacheKey);

  if (!repos) {
    const octokit = getActiveOctokit();
    const fetched: Array<{
      id: number;
      owner: { login: string };
      name: string;
      full_name: string;
      description: string | null;
      default_branch?: string;
      private: boolean;
      html_url: string;
      language: string | null;
      updated_at: string | null;
    }> = [];

    for (let page = 1; page <= 3; page++) {
      const { data } = await octokit.rest.repos.listForAuthenticatedUser({
        sort: 'updated',
        direction: 'desc',
        per_page: 100,
        page,
        affiliation: 'owner,collaborator,organization_member',
      });
      fetched.push(...data);
      if (data.length < 100) {
        break;
      }
    }

    repos = fetched.map((r) => ({
      githubRepoId: r.id,
      owner: r.owner.login,
      name: r.name,
      fullName: r.full_name,
      description: r.description,
      defaultBranch: r.default_branch || 'main',
      isPrivate: r.private,
      htmlUrl: r.html_url,
      language: r.language,
      updatedAt: r.updated_at || new Date().toISOString(),
      isPinned: false,
      pinnedId: null,
    }));

    appCache.set(cacheKey, repos, 120_000);
  }

  const pinnedRows = db.select().from(pinnedRepositories).all();
  const pinnedMap = new Map(pinnedRows.map((p) => [p.githubRepoId, p.id]));

  const query = search.trim().toLowerCase();
  return repos
    .map((repo) => {
      const pinnedId = pinnedMap.get(repo.githubRepoId) ?? null;
      return {
        ...repo,
        isPinned: pinnedId !== null,
        pinnedId,
      };
    })
    .filter((repo) => {
      if (visibility === 'private' && !repo.isPrivate) {
        return false;
      }
      if (visibility === 'public' && repo.isPrivate) {
        return false;
      }
      if (query.length > 0) {
        return (
          repo.fullName.toLowerCase().includes(query) ||
          (repo.description?.toLowerCase().includes(query) ?? false)
        );
      }
      return true;
    });
}

export async function fetchWorkflowFileContent(
  owner: string,
  repo: string,
  filePath: string,
  ref?: string
): Promise<{ content: string; sha: string } | null> {
  const octokit = getActiveOctokit();
  try {
    const { data } = await octokit.rest.repos.getContent({
      owner,
      repo,
      path: filePath,
      ref,
    });

    if (Array.isArray(data) || data.type !== 'file' || !('content' in data) || !data.content) {
      return null;
    }

    const decoded = Buffer.from(data.content, 'base64').toString('utf8');
    return { content: decoded, sha: data.sha };
  } catch {
    return null;
  }
}

export async function fetchRepoRefsAndEnvironments(
  owner: string,
  repo: string,
  defaultBranch: string
): Promise<{ branches: string[]; tags: string[]; environments: string[] }> {
  const cacheKey = `github:refs:${owner}/${repo}`;
  const cached = appCache.get<{ branches: string[]; tags: string[]; environments: string[] }>(cacheKey);
  if (cached) {
    return cached;
  }

  const octokit = getActiveOctokit();
  const [branchesRes, tagsRes, envsRes] = await Promise.allSettled([
    octokit.rest.repos.listBranches({ owner, repo, per_page: 50 }),
    octokit.rest.repos.listTags({ owner, repo, per_page: 30 }),
    octokit.rest.repos.getAllEnvironments({ owner, repo, per_page: 30 }),
  ]);

  const branchNames =
    branchesRes.status === 'fulfilled'
      ? branchesRes.value.data.map((b) => b.name)
      : [defaultBranch];

  if (!branchNames.includes(defaultBranch)) {
    branchNames.unshift(defaultBranch);
  }

  const tagNames =
    tagsRes.status === 'fulfilled' ? tagsRes.value.data.map((t) => t.name) : [];

  const envNames =
    envsRes.status === 'fulfilled' && Array.isArray(envsRes.value.data.environments)
      ? envsRes.value.data.environments.map((e) => e.name)
      : [];

  const result = {
    branches: branchNames,
    tags: tagNames,
    environments: envNames,
  };

  appCache.set(cacheKey, result, 60_000);
  return result;
}

export async function fetchRunJobs(
  owner: string,
  repo: string,
  githubRunId: number,
  forceRefresh = false
): Promise<WorkflowJobDto[]> {
  const cacheKey = `github:jobs:${owner}/${repo}:${githubRunId}`;
  if (!forceRefresh) {
    const cached = appCache.get<WorkflowJobDto[]>(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const octokit = getActiveOctokit();
  const { data } = await octokit.rest.actions.listJobsForWorkflowRun({
    owner,
    repo,
    run_id: githubRunId,
    per_page: 100,
  });

  const jobs: WorkflowJobDto[] = data.jobs.map((job) => ({
    id: job.id,
    name: job.name,
    status: job.status,
    conclusion: job.conclusion,
    startedAt: job.started_at ?? null,
    completedAt: job.completed_at ?? null,
    runnerName: job.runner_name ?? null,
    htmlUrl: job.html_url ?? null,
    steps: (job.steps ?? []).map((step) => ({
      number: step.number,
      name: step.name,
      status: step.status,
      conclusion: step.conclusion ?? null,
      startedAt: step.started_at ?? null,
      completedAt: step.completed_at ?? null,
    })),
  }));

  const isCompleted = jobs.length > 0 && jobs.every((j) => j.status === 'completed');
  appCache.set(cacheKey, jobs, isCompleted ? 300_000 : 8_000);
  return jobs;
}

const TIMESTAMP_REGEX = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z)\s?(.*)$/;
const GROUP_START_REGEX = /^##\[group\](.+)$/;
const ANSI_ESCAPE_REGEX = /\u001b\[[0-9;]*[a-zA-Z]/g;

export async function fetchJobLogs(
  owner: string,
  repo: string,
  jobId: number,
  jobName: string
): Promise<JobLogResponse> {
  const cacheKey = `github:job-log:${owner}/${repo}:${jobId}`;
  const cached = appCache.get<JobLogResponse>(cacheKey);
  if (cached) {
    return cached;
  }

  const octokit = getActiveOctokit();
  let response: { data: unknown };

  const requestLogs = () =>
    octokit.request('GET /repos/{owner}/{repo}/actions/jobs/{job_id}/logs', {
      owner,
      repo,
      job_id: jobId,
    });

  try {
    response = await requestLogs();
  } catch (err) {
    const status =
      err && typeof err === 'object' && 'status' in err
        ? Number((err as { status?: unknown }).status)
        : 0;

    if (status === 410) {
      throw new HttpError(
        410,
        'Job logs have expired and are no longer retained by GitHub (default log retention is 90 days).'
      );
    }
    if (status === 404) {
      throw new HttpError(
        404,
        'Job logs are not available yet. GitHub publishes logs once the runner starts streaming or completes.'
      );
    }
    if (status === 403) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message).toLowerCase()
          : '';
      if (msg.includes('rate limit')) {
        throw err;
      }
      throw new HttpError(
        403,
        'Your GitHub token does not have permission to download job logs (requires Actions: Read).'
      );
    }

    // Retry once on transient GitHub 5xx responses
    if (status >= 500 && status < 600) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      try {
        response = await requestLogs();
      } catch {
        throw new HttpError(
          502,
          'GitHub returned a temporary server error while downloading job logs. Try refreshing in a moment.'
        );
      }
    } else {
      throw err;
    }
  }

  let rawText = '';
  if (typeof response.data === 'string') {
    rawText = response.data;
  } else if (response.data instanceof ArrayBuffer) {
    rawText = Buffer.from(response.data).toString('utf8');
  } else if (Buffer.isBuffer(response.data)) {
    rawText = response.data.toString('utf8');
  } else {
    rawText = String(response.data ?? '');
  }

  // Strip UTF-8 BOM if present
  if (rawText.charCodeAt(0) === 0xfeff) {
    rawText = rawText.slice(1);
  }

  const rawLines = rawText.split(/\r?\n/);
  let currentGroup: string | null = null;
  const lines = rawLines.map((line, index) => {
    const clean = line.replace(ANSI_ESCAPE_REGEX, '');
    const tsMatch = clean.match(TIMESTAMP_REGEX);
    const timestamp = tsMatch ? tsMatch[1] : null;
    const content = tsMatch ? tsMatch[2] : clean;

    const groupMatch = content.match(GROUP_START_REGEX);
    if (groupMatch) {
      currentGroup = groupMatch[1].trim();
    } else if (content.startsWith('##[endgroup]')) {
      currentGroup = null;
    }

    return {
      lineNumber: index + 1,
      timestamp,
      content,
      stepHint: currentGroup,
    };
  });

  const payload: JobLogResponse = {
    jobId,
    jobName,
    lines,
    rawText,
  };

  appCache.set(cacheKey, payload, 120_000);
  return payload;
}
