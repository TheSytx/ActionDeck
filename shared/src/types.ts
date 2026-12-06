export interface AuthStatusResponse {
  needsSetup: boolean;
  authenticated: boolean;
  user: {
    id: number;
    username: string;
  } | null;
  hasGithubToken: boolean;
}

export interface GithubTokenSummary {
  id: number;
  label: string;
  githubLogin: string | null;
  githubAvatarUrl: string | null;
  tokenType: 'fine-grained' | 'classic';
  isActive: boolean;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  used: number;
  resetAt: string;
  percentageRemaining: number;
}

export interface GithubBrowseRepo {
  githubRepoId: number;
  owner: string;
  name: string;
  fullName: string;
  description: string | null;
  defaultBranch: string;
  isPrivate: boolean;
  htmlUrl: string;
  language: string | null;
  updatedAt: string;
  isPinned: boolean;
  pinnedId: number | null;
}

export interface PinnedRepositoryDto {
  id: number;
  githubRepoId: number;
  owner: string;
  name: string;
  fullName: string;
  description: string | null;
  defaultBranch: string;
  isPrivate: boolean;
  htmlUrl: string;
  lastSyncedAt: string | null;
  createdAt: string;
  workflowCount: number;
  activeRunCount: number;
  lastRunStatus: string | null;
  lastRunConclusion: string | null;
  lastRunAt: string | null;
}

export type WorkflowInputType = 'string' | 'choice' | 'boolean' | 'environment' | 'number';

export interface WorkflowDispatchInput {
  name: string;
  description: string;
  required: boolean;
  type: WorkflowInputType;
  defaultValue?: string | boolean;
  options?: string[];
}

export interface WorkflowDto {
  id: number;
  githubWorkflowId: number;
  repoId: number;
  repoFullName: string;
  repoOwner: string;
  repoName: string;
  defaultBranch: string;
  name: string;
  path: string;
  state: string;
  htmlUrl: string;
  isStarred: boolean;
  supportsDispatch: boolean;
  dispatchInputs: WorkflowDispatchInput[];
  lastRunId: number | null;
  lastRunGithubId: number | null;
  lastRunStatus: string | null;
  lastRunConclusion: string | null;
  lastRunAt: string | null;
  updatedAt: string;
}

export interface WorkflowInputsResponse {
  workflowId: number;
  supportsDispatch: boolean;
  inputs: WorkflowDispatchInput[];
  refs: {
    branches: string[];
    tags: string[];
    defaultBranch: string;
  };
  environments: string[];
}

export interface WorkflowRunDto {
  id: number;
  githubRunId: number;
  repoId: number;
  repoFullName: string;
  repoOwner: string;
  repoName: string;
  workflowId: number | null;
  githubWorkflowId: number;
  workflowName: string;
  runNumber: number;
  event: string;
  status: string;
  conclusion: string | null;
  headBranch: string | null;
  headSha: string | null;
  commitMessage: string | null;
  actorLogin: string | null;
  actorAvatarUrl: string | null;
  htmlUrl: string;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowJobStepDto {
  number: number;
  name: string;
  status: string;
  conclusion: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface WorkflowJobDto {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  startedAt: string | null;
  completedAt: string | null;
  runnerName: string | null;
  htmlUrl: string | null;
  steps: WorkflowJobStepDto[];
}

export interface JobLogResponse {
  jobId: number;
  jobName: string;
  lines: Array<{
    lineNumber: number;
    timestamp: string | null;
    content: string;
    stepHint: string | null;
  }>;
  rawText: string;
}

export interface AnalyticsOverviewDto {
  totalRuns: number;
  successCount: number;
  failedCount: number;
  cancelledCount: number;
  inProgressCount: number;
  successRate: number;
  avgDurationMs: number;
  medianDurationMs: number;
  topRepositories: Array<{
    repoId: number;
    fullName: string;
    totalRuns: number;
    successCount: number;
    failedCount: number;
    avgDurationMs: number;
  }>;
  failingWorkflows: Array<{
    workflowId: number | null;
    githubWorkflowId: number;
    workflowName: string;
    repoFullName: string;
    totalRuns: number;
    failedCount: number;
    failureRate: number;
  }>;
  outcomeDistribution: Array<{
    name: string;
    key: 'success' | 'failed' | 'cancelled' | 'in_progress';
    value: number;
  }>;
  dailyActivity: Array<{
    date: string;
    success: number;
    failed: number;
    cancelled: number;
  }>;
}

export interface WebhookConfigDto {
  configured: boolean;
  webhookUrlPath: string;
  hasSecret: boolean;
  recentDeliveries: Array<{
    id: number;
    deliveryId: string;
    eventType: string;
    repoFullName: string | null;
    action: string | null;
    verified: boolean;
    receivedAt: string;
  }>;
}

export interface AppSettingsDto {
  activePollIntervalSec: number;
  idlePollIntervalSec: number;
  webhookConfigured: boolean;
  rateLimit: RateLimitInfo | null;
  pinnedRepoCount: number;
  totalStoredRuns: number;
  dbSizeBytes: number;
}

export interface SystemVersionDto {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  publishedAt: string | null;
  releaseNotes: string | null;
  checkedAt: string;
  updateCheckDisabled: boolean;
  githubRepo: string;
}

export interface DashboardSummaryDto {
  pinnedRepoCount: number;
  workflowCount: number;
  activeRunCount: number;
  successRate24h: number;
  runsLast24h: number;
  activeRuns: WorkflowRunDto[];
  recentRuns: WorkflowRunDto[];
  pinnedRepos: PinnedRepositoryDto[];
}

export interface SseEventPayload {
  type: 'connected' | 'run-updated' | 'job-updated' | 'sync-completed' | 'webhook-received' | 'heartbeat';
  repoFullName?: string;
  githubRunId?: number;
  status?: string;
  conclusion?: string | null;
  timestamp: string;
}
