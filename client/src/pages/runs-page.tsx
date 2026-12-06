import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ChevronDown,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Square,
} from 'lucide-react';
import { normalizeRunStatus, type PinnedRepositoryDto, type WorkflowRunDto } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { formatDuration, formatRelativeTime, shortSha } from '@/lib/utils';
import { usePageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { StatusBadge } from '@/components/status-badge';
import { useToast } from '@/components/ui/toast';

export function RunsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const statusFilter = searchParams.get('status') ?? 'all';
  const repoIdFilter = searchParams.get('repoId') ?? 'all';
  const [search, setSearch] = React.useState('');

  const { data: reposData } = useQuery({
    queryKey: ['repositories'],
    queryFn: () => apiRequest<{ repositories: PinnedRepositoryDto[] }>('/api/repositories'),
  });

  const queryString = React.useMemo(() => {
    const params = new URLSearchParams();
    if (statusFilter !== 'all') {
      params.set('status', statusFilter);
    }
    if (repoIdFilter !== 'all') {
      params.set('repoId', repoIdFilter);
    }
    if (search.trim()) {
      params.set('search', search.trim());
    }
    params.set('limit', '100');
    return params.toString();
  }, [statusFilter, repoIdFilter, search]);

  const { data, isLoading } = useQuery({
    queryKey: ['runs', queryString],
    queryFn: () => apiRequest<{ runs: WorkflowRunDto[] }>(`/api/runs?${queryString}`),
  });

  const syncMutation = useMutation({
    mutationFn: () => apiRequest('/api/repositories/sync-all', { method: 'POST' }),
    onSuccess: () => {
      toast({
        variant: 'success',
        title: 'Runs synchronized',
        description: 'Latest execution states fetched from GitHub.',
      });
      queryClient.invalidateQueries({ queryKey: ['runs'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const runActionMutation = useMutation({
    mutationFn: ({ id, action }: { id: number; action: 're-run' | 're-run-failed' | 'cancel' }) =>
      apiRequest<{ ok: boolean; message: string }>(`/api/runs/${id}/${action}`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      toast({
        variant: 'success',
        title: 'Action sent',
        description: res.message,
      });
      queryClient.invalidateQueries({ queryKey: ['runs'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Action failed',
        description: err instanceof Error ? err.message : 'Unable to execute run action',
      });
    },
  });

  usePageHeader(
    [{ label: 'Workspace', to: '/' }, { label: 'Runs' }],
    <Button
      variant="outline"
      size="sm"
      onClick={() => syncMutation.mutate()}
      disabled={syncMutation.isPending}
    >
      <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
      Refresh Runs
    </Button>,
    [syncMutation.isPending]
  );

  const runs = data?.runs ?? [];

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === 'all') {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">Workflow Runs</h1>
        <p className="text-xs text-zinc-400 mt-1">
          Live execution feed across all pinned repositories. Click any run to inspect step progress and terminal logs.
        </p>
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflow, commit, branch, actor..."
            className="h-9 pl-9 bg-[#111113]"
          />
        </div>

        <Select
          value={repoIdFilter}
          onValueChange={(value) => updateParam('repoId', value)}
        >
          <SelectTrigger
            aria-label="Filter by repository"
            className="h-9 w-[210px] bg-[#111113] text-xs"
          >
            <SelectValue placeholder="All Repositories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Repositories</SelectItem>
            {(reposData?.repositories ?? []).map((repo) => (
              <SelectItem key={repo.id} value={String(repo.id)}>
                {repo.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="inline-flex h-9 items-center rounded-md border border-[#222226] bg-[#111113] p-1">
          {[
            { value: 'all', label: 'All' },
            { value: 'in_progress', label: 'Active' },
            { value: 'success', label: 'Success' },
            { value: 'failed', label: 'Failed' },
            { value: 'cancelled', label: 'Cancelled' },
          ].map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => updateParam('status', tab.value)}
              className={`inline-flex h-full items-center rounded px-2.5 text-xs font-medium transition-colors ${
                statusFilter === tab.value
                  ? 'bg-[#18181b] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Runs table */}
      <div className="rounded-lg border border-[#222226] bg-[#111113] overflow-hidden">
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
            Loading workflow runs...
          </div>
        ) : runs.length === 0 ? (
          <div className="py-14 text-center space-y-2.5">
            <Activity className="h-8 w-8 text-zinc-600 mx-auto" />
            <p className="text-sm font-medium text-zinc-300">No workflow runs recorded</p>
            <p className="text-xs text-zinc-500">
              Pin a repository or adjust your filter criteria to see execution history.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#222226] text-xs font-medium text-zinc-500">
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Workflow</th>
                  <th className="px-4 py-3">Repository</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Commit</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Started</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222226]">
                {runs.map((run) => {
                  const norm = normalizeRunStatus(run.status, run.conclusion);
                  const isActive = norm === 'in_progress';
                  const hasFailedOptions = norm === 'failed' || norm === 'cancelled';

                  return (
                    <tr key={run.id} className="hover:bg-[#18181b] transition-colors">
                      <td className="px-4 py-3">
                        <Link to={`/runs/${run.id}`}>
                          <StatusBadge status={run.status} conclusion={run.conclusion} />
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/runs/${run.id}`}
                          className="font-medium text-zinc-100 hover:text-[#05d7a0] transition-colors block max-w-[200px] truncate"
                        >
                          {run.workflowName}
                        </Link>
                        <span className="font-mono text-[11px] text-zinc-500">
                          #{run.runNumber} · {run.event}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-zinc-300 whitespace-nowrap">
                        {run.repoFullName}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 rounded border border-[#26262b] bg-[#09090b] px-2 py-0.5 font-mono text-[11px] text-zinc-300 max-w-[140px] truncate">
                          <GitBranch className="h-3 w-3 text-zinc-500 shrink-0" />
                          <span className="truncate">{run.headBranch || '-'}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-[220px]">
                        <div className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
                          <GitCommitHorizontal className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                          <span>{shortSha(run.headSha)}</span>
                        </div>
                        {run.commitMessage && (
                          <p className="text-xs text-zinc-400 truncate mt-0.5">
                            {run.commitMessage}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {run.actorAvatarUrl ? (
                            <img
                              src={run.actorAvatarUrl}
                              alt={run.actorLogin || 'actor'}
                              className="h-5 w-5 rounded-full border border-[#26262b]"
                            />
                          ) : (
                            <div className="h-5 w-5 rounded-full bg-[#18181b] border border-[#26262b]" />
                          )}
                          <span className="text-xs text-zinc-300">{run.actorLogin || '-'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-400 whitespace-nowrap">
                        {formatRelativeTime(run.startedAt || run.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-zinc-300 whitespace-nowrap">
                        {formatDuration(run.durationMs)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex justify-end w-[96px]">
                          {isActive ? (
                            <Button
                              variant="danger"
                              size="sm"
                              className="w-full justify-center"
                              onClick={() =>
                                runActionMutation.mutate({ id: run.id, action: 'cancel' })
                              }
                              disabled={runActionMutation.isPending}
                              title="Cancel run"
                            >
                              <Square className="h-3 w-3 fill-current" />
                              Cancel
                            </Button>
                          ) : hasFailedOptions ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  disabled={runActionMutation.isPending}
                                  className="group inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[#222226] bg-[#111113] px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:border-[#2e2e34] hover:bg-[#18181b] hover:text-white focus:outline-none focus:border-[#10b981] data-[state=open]:border-[#10b981] data-[state=open]:ring-1 data-[state=open]:ring-[#05d7a0]/30 disabled:pointer-events-none disabled:opacity-45"
                                >
                                  <RotateCw className="h-3 w-3 text-zinc-400" />
                                  <span>Re-run</span>
                                  <ChevronDown className="h-3 w-3 text-zinc-400 transition-transform duration-200 group-data-[state=open]:rotate-180 group-data-[state=open]:text-[#05d7a0]" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                <DropdownMenuItem
                                  onSelect={() =>
                                    runActionMutation.mutate({
                                      id: run.id,
                                      action: 're-run-failed',
                                    })
                                  }
                                  className="gap-2"
                                >
                                  <RotateCcw className="h-3.5 w-3.5 text-[#f59e0b]" />
                                  <span>Re-run failed jobs</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={() =>
                                    runActionMutation.mutate({
                                      id: run.id,
                                      action: 're-run',
                                    })
                                  }
                                  className="gap-2"
                                >
                                  <RotateCw className="h-3.5 w-3.5 text-[#05d7a0]" />
                                  <span>Re-run all jobs</span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              className="w-full justify-center"
                              onClick={() =>
                                runActionMutation.mutate({ id: run.id, action: 're-run' })
                              }
                              disabled={runActionMutation.isPending}
                              title="Re-run all jobs"
                            >
                              <RotateCw className="h-3 w-3" />
                              Re-run
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
