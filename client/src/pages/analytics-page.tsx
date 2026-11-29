import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { BarChart3, Clock, Loader2 } from 'lucide-react';
import type { AnalyticsOverviewDto } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { formatDuration } from '@/lib/utils';
import { usePageHeader } from '@/components/layout/app-shell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const OUTCOME_COLORS: Record<'success' | 'failed' | 'cancelled' | 'in_progress', string> = {
  success: '#10b981',
  failed: '#ef4444',
  cancelled: '#71717a',
  in_progress: '#f59e0b',
};

export function AnalyticsPage() {
  const [days, setDays] = React.useState(30);

  const { data, isLoading } = useQuery({
    queryKey: ['analytics', days],
    queryFn: () =>
      apiRequest<AnalyticsOverviewDto>(`/api/analytics/overview?days=${days}`),
  });

  usePageHeader(
    [{ label: 'Workspace', to: '/' }, { label: 'Analytics' }],
    <div className="inline-flex h-9 items-center rounded-md border border-[#222226] bg-[#111113] p-1">
      {[7, 30, 90].map((d) => (
        <button
          key={d}
          type="button"
          onClick={() => setDays(d)}
          className={`inline-flex h-full items-center rounded px-2.5 text-xs font-medium transition-colors ${
            days === d ? 'bg-[#18181b] text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {d}d
        </button>
      ))}
    </div>,
    [days]
  );

  if (isLoading || !data) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-xs text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
        Computing SQLite analytics...
      </div>
    );
  }

  const totalBar = Math.max(1, data.successCount + data.failedCount + data.cancelledCount);
  const successPct = (data.successCount / totalBar) * 100;
  const failedPct = (data.failedCount / totalBar) * 100;
  const cancelledPct = (data.cancelledCount / totalBar) * 100;

  const maxRepoRuns = Math.max(1, ...data.topRepositories.map((r) => r.totalRuns));
  const maxFailCount = Math.max(1, ...data.failingWorkflows.map((w) => w.failedCount));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">Analytics</h1>
        <p className="text-xs text-zinc-400 mt-1">
          Instant execution telemetry powered by locally synced SQLite summaries (zero extra GitHub API calls).
        </p>
      </div>

      {data.totalRuns === 0 ? (
        <Card className="border-dashed border-[#2a2a30]">
          <CardContent className="py-16 text-center space-y-2">
            <BarChart3 className="h-8 w-8 text-zinc-600 mx-auto" />
            <p className="text-sm font-medium text-zinc-300">No analytics data yet</p>
            <p className="text-xs text-zinc-500">
              Pin repositories and synchronize workflow runs to populate build metrics.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Segmented horizontal status distribution bar (Coolify style, emerald/red/zinc) */}
          <Card>
            <CardHeader className="py-3.5">
              <CardTitle>Run Outcomes ({days}-day window)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-5 text-xs">
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#10b981]" />
                  <span className="text-zinc-400">Success</span>
                  <span className="font-mono font-semibold text-white">
                    {data.successCount}
                  </span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#ef4444]" />
                  <span className="text-zinc-400">Failed</span>
                  <span className="font-mono font-semibold text-white">
                    {data.failedCount}
                  </span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#71717a]" />
                  <span className="text-zinc-400">Cancelled</span>
                  <span className="font-mono font-semibold text-white">
                    {data.cancelledCount}
                  </span>
                </span>
                {data.inProgressCount > 0 && (
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" />
                    <span className="text-zinc-400">In Progress</span>
                    <span className="font-mono font-semibold text-white">
                      {data.inProgressCount}
                    </span>
                  </span>
                )}
                <span className="ml-auto font-mono text-zinc-300">
                  {data.successRate}% pass rate
                </span>
              </div>

              <div className="h-5 w-full overflow-hidden rounded-md bg-[#18181b] flex">
                {successPct > 0 && (
                  <div
                    style={{ width: `${successPct}%` }}
                    className="h-full bg-[#10b981] transition-all"
                    title={`Success: ${data.successCount}`}
                  />
                )}
                {failedPct > 0 && (
                  <div
                    style={{ width: `${failedPct}%` }}
                    className="h-full bg-[#ef4444] transition-all"
                    title={`Failed: ${data.failedCount}`}
                  />
                )}
                {cancelledPct > 0 && (
                  <div
                    style={{ width: `${cancelledPct}%` }}
                    className="h-full bg-[#71717a] transition-all"
                    title={`Cancelled: ${data.cancelledCount}`}
                  />
                )}
              </div>
            </CardContent>
          </Card>

          {/* Two columns: Most Active Repos + Most Failing Workflows (inline progress bars) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader className="py-3.5">
                <CardTitle>Most Active Repositories</CardTitle>
              </CardHeader>
              <div className="divide-y divide-[#222226]">
                {data.topRepositories.map((repo) => {
                  const pct = Math.max(4, Math.round((repo.totalRuns / maxRepoRuns) * 100));
                  return (
                    <div
                      key={repo.repoId}
                      className="flex items-center justify-between gap-4 px-5 py-3 text-xs"
                    >
                      <span className="font-mono text-zinc-200 truncate flex-1">
                        {repo.fullName}
                      </span>
                      <div className="w-28 h-1.5 rounded-full bg-[#18181b] overflow-hidden shrink-0">
                        <div
                          style={{ width: `${pct}%` }}
                          className="h-full rounded-full bg-[#10b981]"
                        />
                      </div>
                      <span className="font-mono font-semibold text-white w-12 text-right shrink-0">
                        {repo.totalRuns}
                      </span>
                      <span className="font-mono text-zinc-500 w-16 text-right shrink-0">
                        {formatDuration(repo.avgDurationMs)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card>
              <CardHeader className="py-3.5">
                <CardTitle>Most Failing Workflows</CardTitle>
              </CardHeader>
              {data.failingWorkflows.length === 0 ? (
                <CardContent className="py-10 text-center text-xs text-zinc-500">
                  Zero failed workflow runs in the selected period.
                </CardContent>
              ) : (
                <div className="divide-y divide-[#222226]">
                  {data.failingWorkflows.map((wf) => {
                    const pct = Math.max(
                      6,
                      Math.round((wf.failedCount / maxFailCount) * 100)
                    );
                    return (
                      <div
                        key={`${wf.repoFullName}-${wf.githubWorkflowId}`}
                        className="flex items-center justify-between gap-4 px-5 py-3 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-zinc-200 truncate">{wf.workflowName}</p>
                          <p className="font-mono text-[11px] text-zinc-500 truncate">
                            {wf.repoFullName}
                          </p>
                        </div>
                        <div className="w-24 h-1.5 rounded-full bg-[#18181b] overflow-hidden shrink-0">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full rounded-full bg-[#ef4444]"
                          />
                        </div>
                        <span className="font-mono text-red-400 w-14 text-right shrink-0">
                          {wf.failedCount} fail
                        </span>
                        <span className="font-mono text-zinc-500 w-12 text-right shrink-0">
                          {wf.failureRate}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          {/* Donut chart + Build Duration Metrics + Daily Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card>
              <CardHeader className="py-3.5">
                <CardTitle>Run Outcomes Distribution</CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.outcomeDistribution}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={58}
                        outerRadius={84}
                        paddingAngle={2}
                        stroke="#111113"
                        strokeWidth={2}
                      >
                        {data.outcomeDistribution.map((entry) => (
                          <Cell
                            key={entry.key}
                            fill={OUTCOME_COLORS[entry.key]}
                          />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: '#111113',
                          borderColor: '#222226',
                          borderRadius: '6px',
                          fontSize: '12px',
                          color: '#f4f4f5',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="flex flex-wrap justify-center gap-4 pt-2 text-xs">
                  {data.outcomeDistribution.map((item) => (
                    <span key={item.key} className="inline-flex items-center gap-1.5 text-zinc-300">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: OUTCOME_COLORS[item.key] }}
                      />
                      {item.name} ({item.value})
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader className="flex-row items-center justify-between space-y-0 py-3.5">
                <CardTitle>Daily Execution Volume & Duration</CardTitle>
                <div className="flex items-center gap-4 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-zinc-400">
                    <Clock className="h-3.5 w-3.5 text-[#10b981]" />
                    Avg:{' '}
                    <strong className="font-mono text-zinc-100">
                      {formatDuration(data.avgDurationMs)}
                    </strong>
                  </span>
                  <span className="text-zinc-400">
                    Median:{' '}
                    <strong className="font-mono text-zinc-100">
                      {formatDuration(data.medianDurationMs)}
                    </strong>
                  </span>
                </div>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.dailyActivity}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e1e22" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: '#71717a', fontSize: 11 }}
                        axisLine={{ stroke: '#222226' }}
                        tickLine={false}
                        tickFormatter={(val: string) => val.slice(5)}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: '#71717a', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: '#111113',
                          borderColor: '#222226',
                          borderRadius: '6px',
                          fontSize: '12px',
                          color: '#f4f4f5',
                        }}
                      />
                      <Bar dataKey="success" stackId="a" fill="#10b981" name="Success" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="failed" stackId="a" fill="#ef4444" name="Failed" />
                      <Bar dataKey="cancelled" stackId="a" fill="#71717a" name="Cancelled" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
