import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ExternalLink,
  FolderGit2,
  Globe,
  Loader2,
  Lock,
  Pin,
  PinOff,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { GithubBrowseRepo, PinnedRepositoryDto } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { usePageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/status-badge';
import { useToast } from '@/components/ui/toast';

export function RepositoriesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'browse' ? 'browse' : 'pinned';
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [search, setSearch] = React.useState('');
  const [visibility, setVisibility] = React.useState<'all' | 'public' | 'private'>('all');
  const [pinningId, setPinningId] = React.useState<number | null>(null);
  const [syncingId, setSyncingId] = React.useState<number | null>(null);

  const { data: pinnedData, isLoading: loadingPinned } = useQuery({
    queryKey: ['repositories'],
    queryFn: () => apiRequest<{ repositories: PinnedRepositoryDto[] }>('/api/repositories'),
  });

  const {
    data: browseData,
    isLoading: loadingBrowse,
    refetch: refetchBrowse,
    isFetching: fetchingBrowse,
  } = useQuery({
    queryKey: ['github-browse', search, visibility],
    queryFn: () =>
      apiRequest<{ repositories: GithubBrowseRepo[] }>(
        `/api/repositories/github-browse?search=${encodeURIComponent(search)}&visibility=${visibility}`
      ),
    enabled: activeTab === 'browse',
  });

  const pinMutation = useMutation({
    mutationFn: (repo: GithubBrowseRepo) =>
      apiRequest('/api/repositories/pin', {
        method: 'POST',
        body: JSON.stringify({
          githubRepoId: repo.githubRepoId,
          owner: repo.owner,
          name: repo.name,
          fullName: repo.fullName,
          description: repo.description,
          defaultBranch: repo.defaultBranch,
          isPrivate: repo.isPrivate,
          htmlUrl: repo.htmlUrl,
        }),
      }),
    onMutate: (repo) => setPinningId(repo.githubRepoId),
    onSuccess: (_res, repo) => {
      toast({
        variant: 'success',
        groupKey: 'repo-pinned',
        title: 'Repository pinned',
        pluralTitle: (count) => `${count} repositories pinned`,
        description: `${repo.fullName} workflows and recent runs synced.`,
      });
      queryClient.invalidateQueries({ queryKey: ['repositories'] });
      queryClient.invalidateQueries({ queryKey: ['github-browse'] });
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Failed to pin repository',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
    onSettled: () => setPinningId(null),
  });

  const unpinMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/repositories/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast({
        variant: 'info',
        groupKey: 'repo-unpinned',
        title: 'Repository unpinned',
        pluralTitle: (count) => `${count} repositories unpinned`,
        description: 'Removed from active synchronization.',
      });
      queryClient.invalidateQueries({ queryKey: ['repositories'] });
      queryClient.invalidateQueries({ queryKey: ['github-browse'] });
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Failed to unpin repository',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  const syncRepoMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/repositories/${id}/sync?refreshYaml=true`, { method: 'POST' }),
    onMutate: (id) => setSyncingId(id),
    onSuccess: () => {
      toast({
        variant: 'success',
        title: 'Repository synced',
        description: 'Workflows, YAML inputs, and recent runs updated.',
      });
      queryClient.invalidateQueries({ queryKey: ['repositories'] });
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      queryClient.invalidateQueries({ queryKey: ['runs'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Sync failed',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
    onSettled: () => setSyncingId(null),
  });

  usePageHeader(
    [{ label: 'Workspace', to: '/' }, { label: 'Repositories' }],
    activeTab === 'pinned' ? (
      <Button size="sm" onClick={() => setSearchParams({ tab: 'browse' })}>
        <Pin className="h-3.5 w-3.5" />
        Pin Repository
      </Button>
    ) : (
      <Button
        size="sm"
        variant="outline"
        onClick={() => refetchBrowse()}
        disabled={fetchingBrowse}
      >
        <RefreshCw className={`h-3.5 w-3.5 ${fetchingBrowse ? 'animate-spin' : ''}`} />
        Refresh GitHub List
      </Button>
    ),
    [activeTab, fetchingBrowse]
  );

  const pinnedRepos = pinnedData?.repositories ?? [];
  const filteredPinned = pinnedRepos.filter(
    (r) =>
      !search.trim() ||
      r.fullName.toLowerCase().includes(search.trim().toLowerCase()) ||
      (r.description?.toLowerCase().includes(search.trim().toLowerCase()) ?? false)
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Repositories</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Pin repositories to track their GitHub Actions workflows without exhausting API rate limits.
          </p>
        </div>

        {/* Tab switch */}
        <div className="inline-flex h-9 items-center rounded-md border border-[#222226] bg-[#111113] p-1">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`inline-flex h-full items-center rounded px-3 text-xs font-medium transition-colors ${
              activeTab === 'pinned'
                ? 'bg-[#18181b] text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Pinned ({pinnedRepos.length})
          </button>
          <button
            type="button"
            onClick={() => setSearchParams({ tab: 'browse' })}
            className={`inline-flex h-full items-center rounded px-3 text-xs font-medium transition-colors ${
              activeTab === 'browse'
                ? 'bg-[#18181b] text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Browse GitHub
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === 'pinned'
                ? 'Filter pinned repositories...'
                : 'Search personal & organization repositories...'
            }
            className="h-9 pl-9 bg-[#111113]"
          />
        </div>

        {activeTab === 'browse' && (
          <div className="inline-flex h-9 items-center rounded-md border border-[#222226] bg-[#111113] p-1">
            {(['all', 'private', 'public'] as const).map((vis) => (
              <button
                key={vis}
                type="button"
                onClick={() => setVisibility(vis)}
                className={`inline-flex h-full items-center rounded px-2.5 text-xs font-medium capitalize transition-colors ${
                  visibility === vis
                    ? 'bg-[#18181b] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {vis}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Table */}
      {activeTab === 'pinned' ? (
        <div className="rounded-lg border border-[#222226] bg-[#111113] overflow-hidden">
          {loadingPinned ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
              Loading pinned repositories...
            </div>
          ) : filteredPinned.length === 0 ? (
            <div className="py-14 text-center space-y-2.5">
              <FolderGit2 className="h-8 w-8 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-300">No pinned repositories found</p>
              <p className="text-xs text-zinc-500">
                Switch to Browse GitHub to pin repositories you want to monitor.
              </p>
              <Button size="sm" onClick={() => setSearchParams({ tab: 'browse' })}>
                Browse GitHub Repositories
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#222226] text-xs font-medium text-zinc-500">
                    <th className="px-5 py-3">Repository</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Workflows</th>
                    <th className="px-4 py-3">Default Branch</th>
                    <th className="px-4 py-3">Last Synced</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222226]">
                  {filteredPinned.map((repo) => (
                    <tr key={repo.id} className="hover:bg-[#18181b] transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#26262b] bg-[#141417] text-zinc-400">
                            {repo.isPrivate ? (
                              <Lock className="h-3.5 w-3.5" />
                            ) : (
                              <Globe className="h-3.5 w-3.5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <Link
                              to={`/workflows?repoId=${repo.id}`}
                              className="font-medium text-zinc-100 hover:text-[#05d7a0] transition-colors"
                            >
                              {repo.fullName}
                            </Link>
                            {repo.description && (
                              <p className="text-xs text-zinc-500 truncate max-w-md">
                                {repo.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge
                          status={repo.lastRunStatus}
                          conclusion={repo.lastRunConclusion}
                        />
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-zinc-300">
                        {repo.workflowCount}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-zinc-400">
                        {repo.defaultBranch}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-zinc-400">
                        {formatRelativeTime(repo.lastSyncedAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => syncRepoMutation.mutate(repo.id)}
                            disabled={syncingId === repo.id}
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${
                                syncingId === repo.id ? 'animate-spin' : ''
                              }`}
                            />
                            Sync
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => unpinMutation.mutate(repo.id)}
                            title="Unpin repository"
                            className="text-zinc-400 hover:text-red-400"
                          >
                            <PinOff className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-[#222226] bg-[#111113] overflow-hidden">
          {loadingBrowse ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
              Fetching accessible repositories from GitHub...
            </div>
          ) : !browseData || browseData.repositories.length === 0 ? (
            <div className="py-14 text-center text-xs text-zinc-500">
              No repositories matched your filter.
            </div>
          ) : (
            <div className="divide-y divide-[#222226]">
              {browseData.repositories.map((repo) => (
                <div
                  key={repo.githubRepoId}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-[#18181b] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#26262b] bg-[#141417] text-zinc-400">
                      {repo.isPrivate ? (
                        <Lock className="h-3.5 w-3.5" />
                      ) : (
                        <Globe className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-zinc-100 truncate">
                          {repo.fullName}
                        </span>
                        <span className="rounded border border-[#26262b] bg-[#09090b] px-1.5 py-0.5 text-[10px] text-zinc-400">
                          {repo.isPrivate ? 'Private' : 'Public'}
                        </span>
                        {repo.language && (
                          <span className="text-[11px] text-zinc-500">{repo.language}</span>
                        )}
                      </div>
                      {repo.description && (
                        <p className="text-xs text-zinc-500 truncate mt-0.5 max-w-xl">
                          {repo.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={repo.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-[#222226] text-zinc-400 hover:text-zinc-100 hover:bg-[#141417]"
                      title="Open on GitHub"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    {repo.isPinned && repo.pinnedId ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => unpinMutation.mutate(repo.pinnedId!)}
                      >
                        <PinOff className="h-3.5 w-3.5" />
                        Unpin
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => pinMutation.mutate(repo)}
                        disabled={pinningId === repo.githubRepoId}
                      >
                        {pinningId === repo.githubRepoId ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Pin className="h-3.5 w-3.5" />
                        )}
                        Pin
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
