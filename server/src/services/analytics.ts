import { desc, eq } from 'drizzle-orm';
import { normalizeRunStatus, type AnalyticsOverviewDto } from '@actiondeck/shared';
import { db } from '../db/index.js';
import { pinnedRepositories, workflowRuns } from '../db/schema.js';

export function getAnalyticsOverview(days = 30): AnalyticsOverviewDto {
  const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const rows = db
    .select({
      repoId: workflowRuns.repoId,
      repoFullName: pinnedRepositories.fullName,
      workflowId: workflowRuns.workflowId,
      githubWorkflowId: workflowRuns.githubWorkflowId,
      workflowName: workflowRuns.workflowName,
      status: workflowRuns.status,
      conclusion: workflowRuns.conclusion,
      durationMs: workflowRuns.durationMs,
      createdAt: workflowRuns.createdAt,
    })
    .from(workflowRuns)
    .innerJoin(pinnedRepositories, eq(workflowRuns.repoId, pinnedRepositories.id))
    .orderBy(desc(workflowRuns.createdAt))
    .all()
    .filter((r) => r.createdAt >= cutoffDate);

  let successCount = 0;
  let failedCount = 0;
  let cancelledCount = 0;
  let inProgressCount = 0;

  const durations: number[] = [];

  const repoStatsMap = new Map<
    number,
    {
      repoId: number;
      fullName: string;
      totalRuns: number;
      successCount: number;
      failedCount: number;
      durationSum: number;
      durationCount: number;
    }
  >();

  const workflowStatsMap = new Map<
    string,
    {
      workflowId: number | null;
      githubWorkflowId: number;
      workflowName: string;
      repoFullName: string;
      totalRuns: number;
      failedCount: number;
    }
  >();

  const dailyMap = new Map<string, { success: number; failed: number; cancelled: number }>();

  for (const row of rows) {
    const normalized = normalizeRunStatus(row.status, row.conclusion);
    if (normalized === 'success') {
      successCount++;
    } else if (normalized === 'failed') {
      failedCount++;
    } else if (normalized === 'cancelled') {
      cancelledCount++;
    } else if (normalized === 'in_progress') {
      inProgressCount++;
    }

    if (typeof row.durationMs === 'number' && row.durationMs > 0) {
      durations.push(row.durationMs);
    }

    const repoEntry = repoStatsMap.get(row.repoId) ?? {
      repoId: row.repoId,
      fullName: row.repoFullName,
      totalRuns: 0,
      successCount: 0,
      failedCount: 0,
      durationSum: 0,
      durationCount: 0,
    };
    repoEntry.totalRuns++;
    if (normalized === 'success') {
      repoEntry.successCount++;
    }
    if (normalized === 'failed') {
      repoEntry.failedCount++;
    }
    if (typeof row.durationMs === 'number' && row.durationMs > 0) {
      repoEntry.durationSum += row.durationMs;
      repoEntry.durationCount++;
    }
    repoStatsMap.set(row.repoId, repoEntry);

    const wfKey = `${row.repoId}:${row.githubWorkflowId}`;
    const wfEntry = workflowStatsMap.get(wfKey) ?? {
      workflowId: row.workflowId,
      githubWorkflowId: row.githubWorkflowId,
      workflowName: row.workflowName,
      repoFullName: row.repoFullName,
      totalRuns: 0,
      failedCount: 0,
    };
    wfEntry.totalRuns++;
    if (normalized === 'failed') {
      wfEntry.failedCount++;
    }
    workflowStatsMap.set(wfKey, wfEntry);

    const dayKey = row.createdAt.slice(0, 10);
    const dayEntry = dailyMap.get(dayKey) ?? { success: 0, failed: 0, cancelled: 0 };
    if (normalized === 'success') {
      dayEntry.success++;
    } else if (normalized === 'failed') {
      dayEntry.failed++;
    } else if (normalized === 'cancelled') {
      dayEntry.cancelled++;
    }
    dailyMap.set(dayKey, dayEntry);
  }

  const totalRuns = rows.length;
  const completedCount = successCount + failedCount + cancelledCount;
  const successRate =
    completedCount > 0 ? Math.round((successCount / completedCount) * 1000) / 10 : 0;

  durations.sort((a, b) => a - b);
  const avgDurationMs =
    durations.length > 0
      ? Math.round(durations.reduce((acc, val) => acc + val, 0) / durations.length)
      : 0;
  const medianDurationMs =
    durations.length > 0 ? durations[Math.floor(durations.length / 2)] : 0;

  const topRepositories = [...repoStatsMap.values()]
    .sort((a, b) => b.totalRuns - a.totalRuns)
    .slice(0, 8)
    .map((r) => ({
      repoId: r.repoId,
      fullName: r.fullName,
      totalRuns: r.totalRuns,
      successCount: r.successCount,
      failedCount: r.failedCount,
      avgDurationMs: r.durationCount > 0 ? Math.round(r.durationSum / r.durationCount) : 0,
    }));

  const failingWorkflows = [...workflowStatsMap.values()]
    .filter((w) => w.failedCount > 0)
    .sort((a, b) => b.failedCount - a.failedCount || b.totalRuns - a.totalRuns)
    .slice(0, 8)
    .map((w) => ({
      workflowId: w.workflowId,
      githubWorkflowId: w.githubWorkflowId,
      workflowName: w.workflowName,
      repoFullName: w.repoFullName,
      totalRuns: w.totalRuns,
      failedCount: w.failedCount,
      failureRate: w.totalRuns > 0 ? Math.round((w.failedCount / w.totalRuns) * 1000) / 10 : 0,
    }));

  const rawDistribution: AnalyticsOverviewDto['outcomeDistribution'] = [
    { name: 'Success', key: 'success', value: successCount },
    { name: 'Failed', key: 'failed', value: failedCount },
    { name: 'Cancelled', key: 'cancelled', value: cancelledCount },
    { name: 'In Progress', key: 'in_progress', value: inProgressCount },
  ];
  const outcomeDistribution = rawDistribution.filter((item) => item.value > 0);

  const dailyActivity = [...dailyMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([date, counts]) => ({
      date,
      ...counts,
    }));

  return {
    totalRuns,
    successCount,
    failedCount,
    cancelledCount,
    inProgressCount,
    successRate,
    avgDurationMs,
    medianDurationMs,
    topRepositories,
    failingWorkflows,
    outcomeDistribution,
    dailyActivity,
  };
}
