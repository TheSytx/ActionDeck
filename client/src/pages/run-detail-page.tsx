import * as React from 'react';
import { useParams, Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Square,
  XCircle,
} from 'lucide-react';
import {
  normalizeRunStatus,
  type JobLogResponse,
  type WorkflowJobDto,
  type WorkflowRunDto,
} from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { cn, formatDuration, formatRelativeTime, shortSha } from '@/lib/utils';
import { usePageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/status-badge';
import { LogViewer } from '@/components/log-viewer';
import { useToast } from '@/components/ui/toast';

function StepStatusIcon({ status, conclusion }: { status: string; conclusion: string | null }) {
  const norm = normalizeRunStatus(status, conclusion);
  if (norm === 'success') {
    return <CheckCircle2 className="h-3.5 w-3.5 text-[#10b981] shrink-0" />;
  }
  if (norm === 'failed') {
    return <XCircle className="h-3.5 w-3.5 text-red-400 shrink-0" />;
  }
  if (norm === 'in_progress') {
    return <Loader2 className="h-3.5 w-3.5 text-amber-400 animate-spin shrink-0" />;
  }
  return <Circle className="h-3.5 w-3.5 text-zinc-600 shrink-0" />;
}

export function RunDetailPage() {
  const { id } = useParams<{ id: string }>();
  const runId = Number(id);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [selectedJobId, setSelectedJobId] = React.useState<number | null>(null);
  const [selectedStepName, setSelectedStepName] = React.useState<string | null>(null);

  const { data: runData, isLoading: loadingRun } = useQuery({
    queryKey: ['run', runId],
    queryFn: () => apiRequest<{ run: WorkflowRunDto }>(`/api/runs/${runId}`),
    enabled: Number.isFinite(runId),
  });

  const run = runData?.run;
  const runNorm = normalizeRunStatus(run?.status, run?.conclusion);
  const isActive = runNorm === 'in_progress';

  const {
    data: jobsData,
    isLoading: loadingJobs,
    refetch: refetchJobs,
    isFetching: fetchingJobs,
  } = useQuery({
    queryKey: ['run-jobs', runId],
    queryFn: () => apiRequest<{ jobs: WorkflowJobDto[] }>(`/api/runs/${runId}/jobs`),
    enabled: Number.isFinite(runId),
    refetchInterval: isActive ? 8000 : false,
  });

  const jobs = jobsData?.jobs ?? [];

  React.useEffect(() => {
    if (jobs.length > 0 && selectedJobId === null) {
      const failedJob = jobs.find(
        (j) => normalizeRunStatus(j.status, j.conclusion) === 'failed'
      );
      setSelectedJobId(failedJob?.id ?? jobs[0].id);
    }
  }, [jobs, selectedJobId]);

  const activeJob = jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null;

  const {
    data: logData,
    isLoading: loadingLogs,
    error: logError,
  } = useQuery({
    queryKey: ['run-job-logs', runId, activeJob?.id],
    queryFn: () =>
      apiRequest<JobLogResponse>(
        `/api/runs/${runId}/jobs/${activeJob!.id}/logs?jobName=${encodeURIComponent(
          activeJob!.name
        )}`
      ),
    enabled: Boolean(Number.isFinite(runId) && activeJob?.id),
    retry: false,
  });

  const actionMutation = useMutation({
    mutationFn: (action: 're-run' | 're-run-failed' | 'cancel') =>
      apiRequest<{ ok: boolean; message: string }>(`/api/runs/${runId}/${action}`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      toast({
        variant: 'success',
        title: 'Run action dispatched',
        description: res.message,
      });
      queryClient.invalidateQueries({ queryKey: ['run', runId] });
      queryClient.invalidateQueries({ queryKey: ['run-jobs', runId] });
      queryClient.invalidateQueries({ queryKey: ['runs'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Action failed',
        description: err instanceof Error ? err.message : 'Unable to execute action',
      });
    },
  });

  usePageHeader(
    run
      ? [
          { label: 'Workspace', to: '/' },
          { label: run.repoFullName, to: `/workflows?repoId=${run.repoId}` },
          { label: `${run.workflowName} #${run.runNumber}` },
        ]
      : [{ label: 'Workspace', to: '/' }, { label: 'Runs', to: '/runs' }, { label: `Run #${id}` }],
    run ? (
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetchJobs()}
          disabled={fetchingJobs}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${fetchingJobs ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
        {isActive ? (
          <Button
            variant="danger"
            size="sm"
            onClick={() => actionMutation.mutate('cancel')}
            disabled={actionMutation.isPending}
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            Cancel Run
          </Button>
        ) : (
          <>
            {runNorm === 'failed' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => actionMutation.mutate('re-run-failed')}
                disabled={actionMutation.isPending}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Re-run Failed
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => actionMutation.mutate('re-run')}
              disabled={actionMutation.isPending}
            >
              <RotateCw className="h-3.5 w-3.5" />
              Re-run All
            </Button>
          </>
        )}
      </div>
    ) : null,
    [run?.id, run?.status, run?.conclusion, fetchingJobs, actionMutation.isPending]
  );

  if (loadingRun) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-xs text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
        Loading workflow run details...
      </div>
    );
  }

  if (!run) {
    return (
      <div className="py-16 text-center space-y-3">
        <p className="text-sm font-medium text-zinc-300">Workflow run not found</p>
        <Button variant="outline" size="sm" asChild>
          <Link to="/runs">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Runs
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top summary card */}
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-4 py-4 space-y-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-base font-semibold text-white">{run.workflowName}</h1>
              <span className="font-mono text-xs text-zinc-500">#{run.runNumber}</span>
              <StatusBadge status={run.status} conclusion={run.conclusion} />
            </div>
            <p className="text-xs text-zinc-400 truncate max-w-2xl">
              {run.commitMessage || 'No commit message'}
            </p>
          </div>
          <a
            href={run.htmlUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#222226] bg-[#09090b] px-3 py-1.5 text-xs text-zinc-300 hover:bg-[#18181b] hover:text-white transition-colors"
          >
            View on GitHub
            <ExternalLink className="h-3 w-3" />
          </a>
        </CardHeader>

        <CardContent className="grid grid-cols-2 sm:grid-cols-5 gap-4 py-4 border-b border-[#222226] text-xs">
          <div>
            <p className="text-zinc-500">Repository</p>
            <p className="font-mono text-zinc-200 mt-0.5 truncate">{run.repoFullName}</p>
          </div>
          <div>
            <p className="text-zinc-500">Branch</p>
            <p className="font-mono text-zinc-200 mt-0.5 inline-flex items-center gap-1">
              <GitBranch className="h-3 w-3 text-zinc-500" />
              {run.headBranch || '-'}
            </p>
          </div>
          <div>
            <p className="text-zinc-500">Commit</p>
            <p className="font-mono text-zinc-200 mt-0.5 inline-flex items-center gap-1">
              <GitCommitHorizontal className="h-3 w-3 text-zinc-500" />
              {shortSha(run.headSha)}
            </p>
          </div>
          <div>
            <p className="text-zinc-500">Triggered by</p>
            <p className="text-zinc-200 mt-0.5">
              {run.actorLogin || '-'} <span className="text-zinc-500">({run.event})</span>
            </p>
          </div>
          <div>
            <p className="text-zinc-500">Duration & Started</p>
            <p className="font-mono text-zinc-200 mt-0.5 inline-flex items-center gap-1.5">
              <Clock className="h-3 w-3 text-zinc-500" />
              {formatDuration(run.durationMs)} ·{' '}
              <span className="font-sans text-zinc-400">
                {formatRelativeTime(run.startedAt || run.createdAt)}
              </span>
            </p>
          </div>
        </CardContent>

        {/* Jobs & step-by-step progress */}
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-3">
            <CardTitle className="text-xs uppercase tracking-wider text-zinc-400">
              Jobs & Steps ({jobs.length})
            </CardTitle>
            {activeJob?.runnerName && (
              <span className="font-mono text-[11px] text-zinc-500">
                Runner: {activeJob.runnerName}
              </span>
            )}
          </div>

          {loadingJobs ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
              Fetching job breakdown...
            </div>
          ) : jobs.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4">No jobs have been scheduled yet.</p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Job list */}
              <div className="space-y-1.5">
                {jobs.map((job) => {
                  const selected = job.id === activeJob?.id;
                  return (
                    <button
                      key={job.id}
                      type="button"
                      onClick={() => {
                        setSelectedJobId(job.id);
                        setSelectedStepName(null);
                      }}
                      className={cn(
                        'w-full flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors',
                        selected
                          ? 'border-[#10b981]/50 bg-[#18181b] text-white'
                          : 'border-[#222226] bg-[#09090b] text-zinc-300 hover:bg-[#141417]'
                      )}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <StepStatusIcon status={job.status} conclusion={job.conclusion} />
                        <span className="font-medium truncate">{job.name}</span>
                      </span>
                      <span className="font-mono text-[11px] text-zinc-500 shrink-0">
                        {job.steps.length} steps
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active job steps */}
              <div className="lg:col-span-2 rounded-md border border-[#222226] bg-[#09090b] divide-y divide-[#1a1a1e] max-h-56 overflow-y-auto">
                {activeJob && activeJob.steps.length > 0 ? (
                  activeJob.steps.map((step) => {
                    const stepMs =
                      step.startedAt && step.completedAt
                        ? Math.max(0, Date.parse(step.completedAt) - Date.parse(step.startedAt))
                        : null;
                    const isSelectedStep = selectedStepName === step.name;
                    return (
                      <button
                        key={step.number}
                        type="button"
                        onClick={() =>
                          setSelectedStepName((prev) => (prev === step.name ? null : step.name))
                        }
                        className={cn(
                          'w-full flex items-center justify-between gap-3 px-3.5 py-2 text-xs text-left transition-colors',
                          isSelectedStep
                            ? 'bg-[#10b981]/10 text-[#05d7a0]'
                            : 'hover:bg-[#141417] text-zinc-300'
                        )}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <StepStatusIcon status={step.status} conclusion={step.conclusion} />
                          <span className="font-mono text-[11px] text-zinc-500 w-5">
                            {step.number}.
                          </span>
                          <span className="truncate">{step.name}</span>
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500 shrink-0">
                          {formatDuration(stepMs)}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <div className="p-4 text-xs text-zinc-500">
                    Waiting for step telemetry from GitHub runner...
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Monospace Log Viewer */}
      <LogViewer
        jobs={jobs}
        selectedJobId={activeJob?.id ?? null}
        onSelectJob={(jobId) => setSelectedJobId(jobId)}
        selectedStepName={selectedStepName}
        onSelectStep={setSelectedStepName}
        logData={logData}
        isLoadingLogs={loadingLogs}
        logError={logError instanceof Error ? logError : null}
      />
    </div>
  );
}
