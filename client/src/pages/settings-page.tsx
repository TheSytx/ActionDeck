import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpCircle,
  Copy,
  Database,
  ExternalLink,
  Gauge,
  Loader2,
  Lock,
  RefreshCw,
} from 'lucide-react';
import type { AppSettingsDto, SystemVersionDto } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { formatBytes, formatRelativeTime } from '@/lib/utils';
import { usePageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [activePoll, setActivePoll] = React.useState('10');
  const [idlePoll, setIdlePoll] = React.useState('60');
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiRequest<AppSettingsDto>('/api/settings'),
  });

  const { data: versionInfo } = useQuery({
    queryKey: ['system-version'],
    queryFn: () => apiRequest<SystemVersionDto>('/api/system/version'),
    staleTime: 1000 * 60 * 30,
  });

  const checkVersionMutation = useMutation({
    mutationFn: () => apiRequest<SystemVersionDto>('/api/system/version?force=true'),
    onSuccess: (res) => {
      queryClient.setQueryData(['system-version'], res);
      if (res.updateCheckDisabled) {
        toast({
          variant: 'info',
          title: 'Update checks disabled',
          description: 'DISABLE_UPDATE_CHECK=true is active on this instance.',
        });
      } else if (res.updateAvailable && res.latestVersion) {
        toast({
          variant: 'info',
          title: `Update available (v${res.latestVersion})`,
          description: 'Pull the latest container image to upgrade.',
        });
      } else {
        toast({
          variant: 'success',
          title: 'You are up to date',
          description: `Running ActionDeck v${res.currentVersion}.`,
        });
      }
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Version check failed',
        description: err instanceof Error ? err.message : 'Unable to check latest release',
      });
    },
  });

  React.useEffect(() => {
    if (data) {
      setActivePoll(String(data.activePollIntervalSec));
      setIdlePoll(String(data.idlePollIntervalSec));
    }
  }, [data]);

  const refreshRateLimitMutation = useMutation({
    mutationFn: () => apiRequest('/api/settings/rate-limit?refresh=true'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      toast({
        variant: 'success',
        title: 'Rate limit refreshed',
        description: 'Live quota updated from GitHub API.',
      });
    },
  });

  const savePollingMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          activePollIntervalSec: Number(activePoll),
          idlePollIntervalSec: Number(idlePoll),
        }),
      }),
    onSuccess: () => {
      toast({
        variant: 'success',
        title: 'Polling intervals saved',
        description: 'Smart background poller will apply the new cadence.',
      });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Failed to save settings',
        description: err instanceof Error ? err.message : 'Invalid interval values',
      });
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ ok: boolean; message: string }>('/api/settings/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    onSuccess: (res) => {
      setCurrentPassword('');
      setNewPassword('');
      toast({
        variant: 'success',
        title: 'Password updated',
        description: res.message,
      });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Password update failed',
        description: err instanceof Error ? err.message : 'Unable to update password',
      });
    },
  });

  usePageHeader(
    [{ label: 'Manage' }, { label: 'Settings' }],
    <Button
      variant="outline"
      size="sm"
      onClick={() => refetch()}
      disabled={isFetching}
    >
      <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
      Refresh Status
    </Button>,
    [isFetching]
  );

  if (isLoading || !data) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-xs text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
        Loading settings...
      </div>
    );
  }

  const rl = data.rateLimit;
  const resetTimeFormatted = rl
    ? new Date(rl.resetAt).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '-';

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">Settings</h1>
        <p className="text-xs text-zinc-400 mt-1">
          Monitor GitHub API rate-limit usage, tune smart background polling, and manage administrator security.
        </p>
      </div>

      {/* Version & Updates */}
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ArrowUpCircle className="h-4 w-4 text-[#05d7a0]" />
              Version & Updates
            </CardTitle>
            <CardDescription className="mt-1">
              Check for new ActionDeck releases on GitHub ({versionInfo?.githubRepo ?? 'TheSytx/ActionDeck'}).
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {versionInfo?.updateCheckDisabled ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#26262b] bg-[#141417] px-2.5 py-0.5 text-xs font-medium text-zinc-400">
                <span className="h-2 w-2 rounded-full bg-[#71717a]" />
                Checks disabled
              </span>
            ) : versionInfo?.updateAvailable ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                <span className="h-2 w-2 rounded-full bg-[#f59e0b] shadow-[0_0_6px_#f59e0b]" />
                Update available
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10b981]/35 bg-[#10b981]/10 px-2.5 py-0.5 text-xs font-medium text-[#05d7a0]">
                <span className="h-2 w-2 rounded-full bg-[#10b981] shadow-[0_0_6px_#10b981]" />
                Up to date
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => checkVersionMutation.mutate()}
              disabled={checkVersionMutation.isPending || versionInfo?.updateCheckDisabled}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checkVersionMutation.isPending ? 'animate-spin' : ''}`}
              />
              Check Now
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="rounded-md border border-[#222226] bg-[#09090b] p-3.5">
              <p className="text-zinc-500">Current Version</p>
              <p className="font-mono text-base font-semibold text-white mt-1">
                v{versionInfo?.currentVersion ?? '1.0.0'}
              </p>
            </div>
            <div className="rounded-md border border-[#222226] bg-[#09090b] p-3.5">
              <p className="text-zinc-500">Latest Release</p>
              <p className="font-mono text-base font-semibold text-white mt-1">
                {versionInfo?.updateCheckDisabled
                  ? 'Disabled'
                  : versionInfo?.latestVersion
                    ? `v${versionInfo.latestVersion}`
                    : 'Not published yet'}
              </p>
            </div>
            <div className="rounded-md border border-[#222226] bg-[#09090b] p-3.5">
              <p className="text-zinc-500">Last Checked</p>
              <p className="text-sm font-medium text-zinc-200 mt-1">
                {versionInfo?.checkedAt ? formatRelativeTime(versionInfo.checkedAt) : '—'}
              </p>
            </div>
          </div>

          {versionInfo?.updateAvailable && (
            <div className="rounded-md border border-amber-500/25 bg-[#09090b] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-zinc-200">
                  Upgrade to <span className="font-mono text-[#05d7a0]">v{versionInfo.latestVersion}</span> via Docker Compose:
                </p>
                {versionInfo.releaseUrl && (
                  <a
                    href={versionInfo.releaseUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#05d7a0] hover:underline"
                  >
                    Release Notes
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-md border border-[#222226] bg-[#111113] px-3 py-2 font-mono text-xs text-zinc-200 overflow-x-auto">
                  docker compose pull && docker compose up -d
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    await navigator.clipboard.writeText(
                      'docker compose pull && docker compose up -d'
                    );
                    toast({
                      variant: 'success',
                      title: 'Upgrade command copied',
                      description: 'Paste in your ActionDeck directory to update.',
                    });
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </Button>
              </div>
            </div>
          )}

          {!versionInfo?.updateAvailable && versionInfo?.releaseUrl && !versionInfo.updateCheckDisabled && (
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>ActionDeck never auto-modifies containers or mounts docker.sock.</span>
              <a
                href={versionInfo.releaseUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-zinc-300 hover:text-[#05d7a0] transition-colors"
              >
                GitHub Releases
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Live GitHub API Rate Limit */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-[#05d7a0]" />
              GitHub API Rate Limit
            </CardTitle>
            <CardDescription className="mt-1">
              Live core REST API quota for your active Personal Access Token.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refreshRateLimitMutation.mutate()}
            disabled={refreshRateLimitMutation.isPending}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshRateLimitMutation.isPending ? 'animate-spin' : ''}`}
            />
            Check Quota
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {rl ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-semibold font-mono text-white">
                    {rl.remaining.toLocaleString()}
                  </span>
                  <span className="text-xs text-zinc-500 font-mono">
                    / {rl.limit.toLocaleString()} remaining ({rl.percentageRemaining}%)
                  </span>
                </div>
                <span className="text-xs text-zinc-400">
                  Resets at <span className="font-mono text-zinc-200">{resetTimeFormatted}</span>
                </span>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#18181b]">
                <div
                  style={{ width: `${rl.percentageRemaining}%` }}
                  className={`h-full rounded-full transition-all ${
                    rl.percentageRemaining > 25
                      ? 'bg-[#10b981]'
                      : rl.percentageRemaining > 10
                        ? 'bg-[#f59e0b]'
                        : 'bg-[#ef4444]'
                  }`}
                />
              </div>
            </>
          ) : (
            <p className="text-xs text-zinc-500">
              Rate-limit telemetry unavailable. Verify your GitHub token in Tokens & Connections.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Storage & Instance summary */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="h-4 w-4 text-zinc-400" />
            Local SQLite Storage
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="rounded-md border border-[#222226] bg-[#09090b] p-3.5">
            <p className="text-zinc-500">Pinned Repositories</p>
            <p className="font-mono text-lg font-semibold text-white mt-1">
              {data.pinnedRepoCount}
            </p>
          </div>
          <div className="rounded-md border border-[#222226] bg-[#09090b] p-3.5">
            <p className="text-zinc-500">Cached Run Summaries</p>
            <p className="font-mono text-lg font-semibold text-white mt-1">
              {data.totalStoredRuns}
            </p>
          </div>
          <div className="rounded-md border border-[#222226] bg-[#09090b] p-3.5">
            <p className="text-zinc-500">SQLite Database Size</p>
            <p className="font-mono text-lg font-semibold text-white mt-1">
              {formatBytes(data.dbSizeBytes)}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Smart Polling Settings */}
      <Card>
        <CardHeader>
          <CardTitle>Smart Background Polling</CardTitle>
          <CardDescription>
            Controls synchronization cadence when active runs are in progress vs. idle state.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              savePollingMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  Active Runs Poll Interval (seconds, 5–120)
                </label>
                <Input
                  type="number"
                  min={5}
                  max={120}
                  value={activePoll}
                  onChange={(e) => setActivePoll(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  Idle Poll Interval (seconds, 15–600)
                </label>
                <Input
                  type="number"
                  min={15}
                  max={600}
                  value={idlePoll}
                  onChange={(e) => setIdlePoll(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={savePollingMutation.isPending}>
                Save Polling Configuration
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Change Admin Password */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-zinc-400" />
            Administrator Password
          </CardTitle>
          <CardDescription>
            Update the password used to access this ActionDeck instance.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              changePasswordMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Current Password</label>
                <Input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  New Password (min 8 chars)
                </label>
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={changePasswordMutation.isPending}>
                Update Password
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
