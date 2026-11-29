import { getStatusDisplayLabel, normalizeRunStatus } from '@actiondeck/shared';
import { cn } from '@/lib/utils';

interface StatusBadgeProps {
  status: string | null | undefined;
  conclusion?: string | null;
  labelOverride?: string;
  className?: string;
}

export function StatusBadge({
  status,
  conclusion,
  labelOverride,
  className,
}: StatusBadgeProps) {
  const normalized = normalizeRunStatus(status, conclusion);
  const label = labelOverride ?? getStatusDisplayLabel(status, conclusion);

  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 text-xs font-medium bg-[#141417] border-[#26262b] text-zinc-200 whitespace-nowrap',
        className
      )}
    >
      <span className="relative flex h-2 w-2">
        {normalized === 'in_progress' && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
        )}
        <span
          className={cn(
            'relative inline-flex h-2 w-2 rounded-full',
            normalized === 'success' && 'bg-[#10b981] shadow-[0_0_8px_#10b981]',
            normalized === 'in_progress' && 'bg-[#f59e0b] shadow-[0_0_8px_#f59e0b]',
            normalized === 'failed' && 'bg-[#ef4444] shadow-[0_0_8px_#ef4444]',
            (normalized === 'cancelled' || normalized === 'idle') && 'bg-[#71717a]'
          )}
        />
      </span>
      <span>{label}</span>
    </span>
  );
}
