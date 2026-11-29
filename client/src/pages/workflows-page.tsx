import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpDown,
  ChevronDown,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
  RotateCw,
  Search,
  Workflow as WorkflowIcon,
} from 'lucide-react';
import type { PinnedRepositoryDto, WorkflowDto } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { useDispatchModal, usePageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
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
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { StatusBadge } from '@/components/status-badge';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useToast } from '@/components/ui/toast';

type WorkflowSortOption = 'recent' | 'name' | 'status' | 'repo';

const SORT_LABELS: Record<WorkflowSortOption, string> = {
  recent: 'Most Recent',
  name: 'Name (A-Z)',
  status: 'Status',
  repo: 'Repository',
};

export function WorkflowsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const openDispatchModal = useDispatchModal();

  const repoIdFilter = searchParams.get('repoId') ?? 'all';
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [dispatchableOnly, setDispatchableOnly] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<WorkflowSortOption>('recent');
  const [search, setSearch] = React.useState('');

  const { data: reposData } = useQuery({
    queryKey: ['repositories'],
    queryFn: () => apiRequest<{ repositories: PinnedRepositoryDto[] }>('/api/repositories'),
  });

  const queryString = React.useMemo(() => {
    const params = new URLSearchParams();
    if (repoIdFilter !== 'all') {
      params.set('repoId', repoIdFilter);
    }
    if (statusFilter !== 'all') {
      params.set('status', statusFilter);
    }
    if (dispatchableOnly) {
      params.set('dispatchable', 'true');
    }
    if (search.trim()) {
      params.set('search', search.trim());
    }
    params.set('sort', sortBy);
    return params.toString();
  }, [repoIdFilter, statusFilter, dispatchableOnly, search, sortBy]);

  const { data, isLoading } = useQuery({
    queryKey: ['workflows', queryString],
    queryFn: () => apiRequest<{ workflows: WorkflowDto[] }>(`/api/workflows?${queryString}`),
  });

  const syncAllMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/repositories/sync-all?refreshYaml=true', { method: 'POST' }),
    onSuccess: () => {
      toast({
        variant: 'success',
        title: 'Workflows refreshed',
        description: 'All workflow definitions and YAML triggers updated.',
      });
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      queryClient.invalidateQueries({ queryKey: ['runs'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Refresh failed',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  const rerunMutation = useMutation({
    mutationFn: (runId: number) =>
      apiRequest<{ ok: boolean; message: string }>(`/api/runs/${runId}/re-run`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      toast({
        variant: 'success',
        title: 'Re-run requested',
        description: res.message,
      });
      queryClient.invalidateQueries({ queryKey: ['runs'] });
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Re-run failed',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  const selectedRepo = reposData?.repositories.find((r) => String(r.id) === repoIdFilter);

  usePageHeader(
    selectedRepo
      ? [
          { label: 'Workspace', to: '/' },
          { label: selectedRepo.fullName, to: '/repositories' },
          { label: 'Workflows' },
        ]
      : [{ label: 'Workspace', to: '/' }, { label: 'Workflows' }],
    <Button
      variant="outline"
      size="sm"
      onClick={() => syncAllMutation.mutate()}
      disabled={syncAllMutation.isPending}
    >
      <RefreshCw className={`h-3.5 w-3.5 ${syncAllMutation.isPending ? 'animate-spin' : ''}`} />
      Sync YAML & Workflows
    </Button>,
    [selectedRepo?.fullName, syncAllMutation.isPending]
  );

  const workflows = data?.workflows ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">Workflows</h1>
        <p className="text-xs text-zinc-400 mt-1">
          Unified GitHub Actions catalog across pinned repositories with dynamic workflow_dispatch execution.
        </p>
      </div>

      {/* Filters toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflows or paths..."
            className="h-9 pl-9 bg-[#111113]"
          />
        </div>

        <Select
          value={repoIdFilter}
          onValueChange={(value) => {
            if (value === 'all') {
              setSearchParams({});
            } else {
              setSearchParams({ repoId: value });
            }
          }}
        >
          <SelectTrigger
            aria-label="Filter by repository"
            className="h-9 w-[200px] bg-[#111113] text-xs"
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

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger
            aria-label="Filter by status"
            className="h-9 w-[148px] bg-[#111113] text-xs"
          >
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="success">Success</SelectItem>
            <SelectItem value="in_progress">In Progress</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>

        <div className="flex h-9 items-center gap-2 rounded-md border border-[#222226] bg-[#111113] px-3">
          <Switch
            id="dispatchable-only"
            checked={dispatchableOnly}
            onCheckedChange={setDispatchableOnly}
          />
          <label
            htmlFor="dispatchable-only"
            className="text-xs text-zinc-300 cursor-pointer select-none whitespace-nowrap"
          >
            Triggerable only
          </label>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="group inline-flex h-9 items-center gap-2 rounded-md border border-[#222226] bg-[#111113] px-3 text-xs text-zinc-300 transition-colors hover:border-[#2e2e34] hover:bg-[#18181b] focus:outline-none focus:border-[#10b981] data-[state=open]:border-[#10b981] data-[state=open]:ring-1 data-[state=open]:ring-[#05d7a0]/30"
            >
              <ArrowUpDown className="h-3.5 w-3.5 text-zinc-500" />
              <span>
                Sort: <span className="font-medium text-zinc-100">{SORT_LABELS[sortBy]}</span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 group-data-[state=open]:rotate-180 group-data-[state=open]:text-[#05d7a0]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuLabel>Sort workflows by</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={sortBy}
              onValueChange={(value) => setSortBy(value as WorkflowSortOption)}
            >
              <DropdownMenuRadioItem value="recent">Most Recent</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="name">Name (A-Z)</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="status">Status</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="repo">Repository</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-[#222226] bg-[#111113] overflow-hidden">
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
            Loading workflows...
          </div>
        ) : workflows.length === 0 ? (
          <div className="py-14 text-center space-y-2.5">
            <WorkflowIcon className="h-8 w-8 text-zinc-600 mx-auto" />
            <p className="text-sm font-medium text-zinc-300">No workflows found</p>
            <p className="text-xs text-zinc-500">
              Pin a repository with GitHub Actions or adjust your current filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#222226] text-xs font-medium text-zinc-500">
                  <th className="px-5 py-3">Workflow</th>
                  <th className="px-4 py-3">Repository</th>
                  <th className="px-4 py-3">Last Status</th>
                  <th className="px-4 py-3">Trigger</th>
                  <th className="px-4 py-3">Last Run</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222226]">
                {workflows.map((wf) => (
                  <tr key={wf.id} className="hover:bg-[#18181b] transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#26262b] bg-[#141417] text-zinc-400">
                          <WorkflowIcon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-zinc-100 truncate">{wf.name}</span>
                            <a
                              href={wf.htmlUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-zinc-500 hover:text-zinc-200"
                              title="Open workflow on GitHub"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                          <p className="font-mono text-[11px] text-zinc-500 truncate">{wf.path}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-zinc-300">
                      {wf.repoFullName}
                    </td>
                    <td className="px-4 py-3.5">
                      {wf.lastRunId ? (
                        <Link to={`/runs/${wf.lastRunId}`}>
                          <StatusBadge
                            status={wf.lastRunStatus}
                            conclusion={wf.lastRunConclusion}
                          />
                        </Link>
                      ) : (
                        <StatusBadge status={null} conclusion={null} />
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {wf.supportsDispatch ? (
                        <span className="inline-flex items-center gap-1.5 rounded border border-[#10b981]/30 bg-[#10b981]/10 px-2 py-0.5 font-mono text-[11px] text-[#05d7a0]">
                          workflow_dispatch
                          {wf.dispatchInputs.length > 0 && (
                            <span className="text-zinc-400">
                              ({wf.dispatchInputs.length})
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="font-mono text-[11px] text-zinc-500">event-only</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-zinc-400">
                      {formatRelativeTime(wf.lastRunAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {wf.lastRunId && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => rerunMutation.mutate(wf.lastRunId!)}
                            disabled={rerunMutation.isPending}
                            title="Re-run latest execution"
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                            Re-run
                          </Button>
                        )}

                        {wf.supportsDispatch ? (
                          <Button size="sm" onClick={() => openDispatchModal(wf)}>
                            <Play className="h-3 w-3 fill-current" />
                            Run Workflow
                          </Button>
                        ) : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span tabIndex={0} className="inline-block">
                                <Button size="sm" variant="secondary" disabled>
                                  <Play className="h-3 w-3" />
                                  Run Workflow
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>
                              Manual trigger unavailable: this workflow YAML does not define an{' '}
                              <code className="font-mono text-[#05d7a0]">on.workflow_dispatch</code>{' '}
                              event. You can still re-run past executions.
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
