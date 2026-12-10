import * as React from 'react';
import {
  AlertCircle,
  Archive,
  ArrowDownToLine,
  Clock,
  Copy,
  Download,
  Loader2,
  Search,
  WrapText,
} from 'lucide-react';
import type { JobLogResponse, WorkflowJobDto } from '@actiondeck/shared';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { StatusBadge } from './status-badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { useToast } from './ui/toast';

interface LogViewerProps {
  jobs: WorkflowJobDto[];
  selectedJobId: number | null;
  onSelectJob: (jobId: number) => void;
  selectedStepName: string | null;
  onSelectStep: (stepName: string | null) => void;
  logData: JobLogResponse | undefined;
  isLoadingLogs: boolean;
  logError: Error | null;
}

export function LogViewer({
  jobs,
  selectedJobId,
  onSelectJob,
  selectedStepName,
  onSelectStep,
  logData,
  isLoadingLogs,
  logError,
}: LogViewerProps) {
  const { toast } = useToast();
  const [search, setSearch] = React.useState('');
  const [showTimestamps, setShowTimestamps] = React.useState(true);
  const [wrapLines, setWrapLines] = React.useState(false);
  const [autoScroll, setAutoScroll] = React.useState(true);

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const selectedJob = jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null;

  const filteredLines = React.useMemo(() => {
    const lines = logData?.lines ?? [];
    let result = lines;

    if (selectedStepName) {
      const target = selectedStepName.toLowerCase();
      const matched = lines.filter(
        (l) =>
          (l.stepHint && l.stepHint.toLowerCase().includes(target)) ||
          l.content.toLowerCase().includes(target)
      );
      if (matched.length > 0) {
        result = matched;
      }
    }

    const q = search.trim().toLowerCase();
    if (q.length > 0) {
      result = result.filter((l) => l.content.toLowerCase().includes(q));
    }

    return result;
  }, [logData, selectedStepName, search]);

  React.useEffect(() => {
    if (autoScroll && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [filteredLines.length, autoScroll]);

  const handleCopy = async () => {
    if (!logData?.rawText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(logData.rawText);
      toast({
        variant: 'success',
        title: 'Logs copied',
        description: 'Raw job log copied to clipboard.',
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Copy failed',
        description: 'Unable to access clipboard.',
      });
    }
  };

  const handleDownload = () => {
    if (!logData?.rawText) {
      return;
    }
    const blob = new Blob([logData.rawText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeName = (selectedJob?.name || `job-${logData.jobId}`)
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-');
    link.download = `${safeName}.log`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const renderHighlighted = (text: string) => {
    const q = search.trim();
    if (!q) {
      return text;
    }
    const lowerText = text.toLowerCase();
    const lowerQ = q.toLowerCase();
    const idx = lowerText.indexOf(lowerQ);
    if (idx === -1) {
      return text;
    }
    return (
      <>
        {text.slice(0, idx)}
        <mark className="rounded bg-[#10b981]/30 px-0.5 text-[#05d7a0]">
          {text.slice(idx, idx + q.length)}
        </mark>
        {text.slice(idx + q.length)}
      </>
    );
  };

  return (
    <div className="rounded-lg border border-[#222226] bg-[#111113] overflow-hidden">
      {/* Toolbar inspired by Coolify deployment logs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222226] px-3.5 py-2.5 bg-[#111113]">
        <div className="flex flex-wrap items-center gap-2">
          {/* Job selector */}
          {jobs.length > 0 && (
            <Select
              value={selectedJob ? String(selectedJob.id) : ''}
              onValueChange={(value) => {
                onSelectStep(null);
                onSelectJob(Number(value));
              }}
            >
              <SelectTrigger
                aria-label="Select job"
                className="h-9 w-auto min-w-[140px] max-w-[240px] bg-[#09090b] text-xs font-medium"
              >
                <SelectValue placeholder="Select job" />
              </SelectTrigger>
              <SelectContent>
                {jobs.map((job) => (
                  <SelectItem key={job.id} value={String(job.id)}>
                    {job.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Step filter */}
          {selectedJob && selectedJob.steps.length > 0 && (
            <Select
              value={selectedStepName ?? '__all__'}
              onValueChange={(value) =>
                onSelectStep(value === '__all__' ? null : value)
              }
            >
              <SelectTrigger
                aria-label="Filter by step"
                className="h-9 w-auto min-w-[160px] max-w-[260px] bg-[#09090b] text-xs"
              >
                <SelectValue placeholder="All steps" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">
                  All steps ({selectedJob.steps.length})
                </SelectItem>
                {selectedJob.steps.map((step) => (
                  <SelectItem key={step.number} value={step.name}>
                    {step.number}. {step.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <div className="h-5 w-px bg-[#222226] mx-0.5 hidden sm:block" />

          {/* Icon controls */}
          <button
            type="button"
            onClick={() => setShowTimestamps((v) => !v)}
            title="Toggle timestamps"
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-md border text-xs transition-colors',
              showTimestamps
                ? 'border-[#10b981]/50 bg-[#10b981]/15 text-[#05d7a0]'
                : 'border-[#222226] bg-[#09090b] text-zinc-400 hover:border-[#2e2e34] hover:text-zinc-200'
            )}
          >
            <Clock className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setAutoScroll((v) => !v)}
            title="Toggle auto-scroll"
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-md border text-xs transition-colors',
              autoScroll
                ? 'border-[#10b981]/50 bg-[#10b981]/15 text-[#05d7a0]'
                : 'border-[#222226] bg-[#09090b] text-zinc-400 hover:border-[#2e2e34] hover:text-zinc-200'
            )}
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setWrapLines((v) => !v)}
            title="Toggle line wrap"
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-md border text-xs transition-colors',
              wrapLines
                ? 'border-[#10b981]/50 bg-[#10b981]/15 text-[#05d7a0]'
                : 'border-[#222226] bg-[#09090b] text-zinc-400 hover:border-[#2e2e34] hover:text-zinc-200'
            )}
          >
            <WrapText className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!logData?.rawText}
            title="Copy raw logs"
            className="flex h-9 w-9 items-center justify-center rounded-md border border-[#222226] bg-[#09090b] text-zinc-400 hover:border-[#2e2e34] hover:text-zinc-200 disabled:opacity-40 transition-colors"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!logData?.rawText}
            title="Download log file"
            className="flex h-9 w-9 items-center justify-center rounded-md border border-[#222226] bg-[#09090b] text-zinc-400 hover:border-[#2e2e34] hover:text-zinc-200 disabled:opacity-40 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          {selectedJob && (
            <StatusBadge
              status={selectedJob.status}
              conclusion={selectedJob.conclusion}
              className="ml-1"
            />
          )}
        </div>

        {/* Find in logs */}
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find in logs"
            className="h-9 w-full rounded-md border border-[#222226] bg-[#09090b] pl-9 pr-10 text-xs text-zinc-200 placeholder:text-zinc-500 transition-colors hover:border-[#2e2e34] focus:border-[#10b981] focus:outline-none focus:ring-1 focus:ring-[#05d7a0]/40"
          />
          {search.trim().length > 0 && (
            <span className="absolute right-2.5 top-2.5 font-mono text-[10px] text-zinc-500">
              {filteredLines.length}
            </span>
          )}
        </div>
      </div>

      {/* Terminal viewport */}
      <div
        ref={containerRef}
        className="h-[520px] overflow-auto bg-[#09090b] p-4 font-mono text-[12px] leading-relaxed"
      >
        {isLoadingLogs ? (
          <div className="flex h-full items-center justify-center gap-2 text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
            <span>Loading job logs from GitHub...</span>
          </div>
        ) : logError ? (
          (() => {
            const status = logError instanceof ApiError ? logError.status : 0;
            const isExpired = status === 410;
            const isPending = status === 404;
            const title = isExpired
              ? 'Job logs have expired'
              : isPending
                ? 'Logs not available yet'
                : 'Unable to load job logs';

            return (
              <div className="flex h-full flex-col items-center justify-center gap-2.5 text-center px-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#222226] bg-[#111113] text-zinc-400">
                  {isExpired ? (
                    <Archive className="h-4 w-4 text-zinc-400" />
                  ) : isPending ? (
                    <Clock className="h-4 w-4 text-[#f59e0b]" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-red-400" />
                  )}
                </div>
                <p className="text-sm font-medium text-zinc-200">{title}</p>
                <p className="text-xs text-zinc-500 max-w-md font-sans">{logError.message}</p>
              </div>
            );
          })()
        ) : filteredLines.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">
            {search.trim() ? 'No log lines match your search.' : 'No log output recorded for this job.'}
          </div>
        ) : (
          <div className="space-y-0.5">
            {filteredLines.map((line) => {
              const isErrorLine =
                line.content.startsWith('##[error]') ||
                /\berror[:\s]/i.test(line.content);
              const isWarnLine = line.content.startsWith('##[warning]');
              const isGroupLine = line.content.startsWith('##[group]');

              return (
                <div
                  key={line.lineNumber}
                  className={cn(
                    'flex gap-3 rounded px-1.5 py-0.5 hover:bg-[#141418]',
                    wrapLines ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'
                  )}
                >
                  <span className="w-10 shrink-0 select-none text-right text-zinc-600">
                    {line.lineNumber}
                  </span>
                  {showTimestamps && (
                    <span className="w-44 shrink-0 select-none text-zinc-500">
                      {line.timestamp
                        ? line.timestamp.replace('T', ' ').slice(0, 19)
                        : ''}
                    </span>
                  )}
                  <span
                    className={cn(
                      'flex-1',
                      isErrorLine && 'text-red-400',
                      !isErrorLine && isWarnLine && 'text-amber-300',
                      !isErrorLine && !isWarnLine && isGroupLine && 'text-[#05d7a0] font-medium',
                      !isErrorLine && !isWarnLine && !isGroupLine && 'text-zinc-300'
                    )}
                  >
                    {renderHighlighted(line.content)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
