import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  FolderGit2,
  GitBranch,
  Plus,
  RefreshCw,
  Workflow,
} from 'lucide-react';
import type { DashboardSummaryDto } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { formatDuration, formatRelativeTime, shortSha } from '@/lib/utils';
import { usePageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/status-badge';
import { useToast } from '@/components/ui/toast';

export function DashboardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiRequest<DashboardSummaryDto>('/api/dashboard/summary'),
  });

  const syncAllMutation = useMutation({
    mutationFn: () => apiRequest('/api/repositories/sync-all', { method: 'POST' }),
    onSuccess: () => {
      toast({
        variant: 'success',
        title: 'Synchronization complete',
        description: 'Pinned repositories and runs have been updated.',
      });
      queryClient.invalidateQueries();
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Sync failed',
        description: err instanceof Error ? err.message : 'Unable to sync repositories',
      });
    },
  });

  usePageHeader(
    [{ label: 'Workspace' }, { label: 'Dashboard' }],
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() => syncAllMutation.mutate()}
        disabled={syncAllMutation.isPending}
      >
        <RefreshCw className={`h-3.5 w-3.5 ${syncAllMutation.isPending ? 'animate-spin' : ''}`} />
        Sync Now
      </Button>
      <Button size="sm" onClick={() => navigate('/repositories?tab=browse')}>
        <Plus className="h-3.5 w-3.5" />
        Pin Repository
      </Button>
    </div>,
    [syncAllMutation.isPending]
  );

  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-lg border border-[#222226] bg-[#111113] animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-lg border border-[#222226] bg-[#111113] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">Dashboard</h1>
        <p className="text-xs text-zinc-400 mt-1">
          Live overview of your pinned repositories, workflows, and active GitHub Actions executions.
        </p>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-zinc-400">Pinned Repositories</p>
              <p className="text-2xl font-semibold text-white mt-1 font-mono">
                {data.pinnedRepoCount}
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#18181b] border border-[#26262b] text-zinc-300">
              <FolderGit2 className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-zinc-400">Tracked Workflows</p>
              <p className="text-2xl font-semibold text-white mt-1 font-mono">
                {data.workflowCount}
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#18181b] border border-[#26262b] text-zinc-300">
              <Workflow className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-zinc-400">Active Runs</p>
              <p className="text-2xl font-semibold text-white mt-1 font-mono">
                {data.activeRunCount}
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-400">
              <Activity className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-zinc-400">24h Success Rate</p>
              <p className="text-2xl font-semibold text-white mt-1 font-mono">
                {data.runsLast24h > 0 ? `${data.successRate24h}%` : '—'}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">{data.runsLast24h} runs in 24h</p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#10b981]/10 border border-[#10b981]/25 text-[#05d7a0]">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Onboarding empty state when no repos are pinned */}
      {data.pinnedRepoCount === 0 && (
        <Card className="border-dashed border-[#2a2a30]">
          <CardContent className="py-12 text-center space-y-3">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-[#10b981]/15 border border-[#10b981]/30 text-[#05d7a0]">
              <FolderGit2 className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-white">No repositories pinned yet</h2>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              ActionDeck only synchronizes repositories you explicitly pin to preserve your GitHub API rate limit. Pin your first repository to view workflows and live runs.
            </p>
            <Button onClick={() => navigate('/repositories?tab=browse')}>
              <Plus className="h-4 w-4" />
              Browse GitHub Repositories
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Active runs live section */}
      {data.activeRuns.length > 0 && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 py-3.5">
            <CardTitle className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
              Active Executions ({data.activeRuns.length})
            </CardTitle>
            <Link
              to="/runs?status=in_progress"
              className="text-xs text-zinc-400 hover:text-[#05d7a0] inline-flex items-center gap-1"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <div className="divide-y divide-[#222226]">
            {data.activeRuns.map((run) => (
              <Link
                key={run.id}
                to={`/runs/${run.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-[#18181b] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <StatusBadge status={run.status} conclusion={run.conclusion} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-100 truncate">
                      {run.workflowName}{' '}
                      <span className="font-mono text-xs text-zinc-500">#{run.runNumber}</span>
                    </p>
                    <p className="text-xs text-zinc-400 truncate">
                      {run.repoFullName} · {run.commitMessage || shortSha(run.headSha)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1 font-mono text-zinc-300">
                    <GitBranch className="h-3 w-3 text-zinc-500" />
                    {run.headBranch || '-'}
                  </span>
                  <span>{formatRelativeTime(run.startedAt || run.createdAt)}</span>
                </div>
              </Link>
            ))}
          </div>
        </Card>
      )}

      {/* Two-column layout: Recent Runs + Pinned Repos */}
      {data.pinnedRepoCount > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2">
            <CardHeader className="flex-row items-center justify-between space-y-0 py-3.5">
              <CardTitle>Recent Runs</CardTitle>
              <Link
                to="/runs"
                className="text-xs text-zinc-400 hover:text-[#05d7a0] inline-flex items-center gap-1"
              >
                All runs <ArrowRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            {data.recentRuns.length === 0 ? (
              <CardContent className="py-10 text-center text-xs text-zinc-500">
                No workflow runs synced yet.
              </CardContent>
            ) : (
              <div className="divide-y divide-[#222226]">
                {data.recentRuns.map((run) => (
                  <Link
                    key={run.id}
                    to={`/runs/${run.id}`}
                    className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-[#18181b] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-zinc-100 truncate">
                          {run.workflowName}
                        </p>
                        <span className="text-xs font-mono text-zinc-500">#{run.runNumber}</span>
                      </div>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        <span className="font-mono text-zinc-300">{run.repoFullName}</span>
                        {' · '}
                        {run.headBranch} ({shortSha(run.headSha)})
                      </p>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <StatusBadge status={run.status} conclusion={run.conclusion} />
                      <div className="text-right w-16 hidden sm:block">
                        <p className="text-xs font-mono text-zinc-300">
                          {formatDuration(run.durationMs)}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          {formatRelativeTime(run.createdAt)}
                        </p>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 py-3.5">
              <CardTitle>Pinned Repositories</CardTitle>
              <Link
                to="/repositories"
                className="text-xs text-zinc-400 hover:text-[#05d7a0] inline-flex items-center gap-1"
              >
                Manage <ArrowRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            <div className="divide-y divide-[#222226]">
              {data.pinnedRepos.map((repo) => (
                <Link
                  key={repo.id}
                  to={`/workflows?repoId=${repo.id}`}
                  className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#18181b] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-100 truncate">{repo.fullName}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      {repo.workflowCount} workflows · synced {formatRelativeTime(repo.lastSyncedAt)}
                    </p>
                  </div>
                  <StatusBadge
                    status={repo.lastRunStatus}
                    conclusion={repo.lastRunConclusion}
                  />
                </Link>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
