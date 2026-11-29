export type NormalizedStatus = 'success' | 'in_progress' | 'failed' | 'cancelled' | 'idle';

export function normalizeRunStatus(
  status: string | null | undefined,
  conclusion: string | null | undefined
): NormalizedStatus {
  if (!status) {
    return 'idle';
  }

  const normalizedStatus = status.toLowerCase();
  if (
    normalizedStatus === 'queued' ||
    normalizedStatus === 'in_progress' ||
    normalizedStatus === 'waiting' ||
    normalizedStatus === 'requested' ||
    normalizedStatus === 'pending'
  ) {
    return 'in_progress';
  }

  const normalizedConclusion = conclusion?.toLowerCase() ?? '';
  if (normalizedConclusion === 'success') {
    return 'success';
  }
  if (
    normalizedConclusion === 'failure' ||
    normalizedConclusion === 'timed_out' ||
    normalizedConclusion === 'action_required' ||
    normalizedConclusion === 'startup_failure'
  ) {
    return 'failed';
  }
  if (
    normalizedConclusion === 'cancelled' ||
    normalizedConclusion === 'skipped' ||
    normalizedConclusion === 'stale' ||
    normalizedConclusion === 'neutral'
  ) {
    return 'cancelled';
  }

  return 'idle';
}

export function getStatusDisplayLabel(
  status: string | null | undefined,
  conclusion: string | null | undefined
): string {
  if (!status) {
    return 'No runs';
  }

  const s = status.toLowerCase();
  if (s === 'queued' || s === 'requested' || s === 'pending') {
    return 'Queued';
  }
  if (s === 'waiting') {
    return 'Waiting';
  }
  if (s === 'in_progress') {
    return 'In Progress';
  }

  const c = conclusion?.toLowerCase() ?? '';
  switch (c) {
    case 'success':
      return 'Success';
    case 'failure':
      return 'Failed';
    case 'timed_out':
      return 'Timed Out';
    case 'action_required':
      return 'Action Required';
    case 'startup_failure':
      return 'Startup Failure';
    case 'cancelled':
      return 'Cancelled';
    case 'skipped':
      return 'Skipped';
    case 'neutral':
      return 'Neutral';
    case 'stale':
      return 'Stale';
    default:
      return 'Completed';
  }
}
