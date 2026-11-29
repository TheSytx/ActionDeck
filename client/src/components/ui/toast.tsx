import * as React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ToastOptions {
  title: string;
  description?: string;
  variant: 'success' | 'error' | 'info';
  groupKey?: string;
  pluralTitle?: (count: number) => string;
}

interface ToastItem {
  id: number;
  groupKey: string;
  title: string;
  baseTitle: string;
  pluralTitle?: (count: number) => string;
  description?: string;
  variant: 'success' | 'error' | 'info';
  count: number;
  updatedAt: number;
}

interface ToastContextValue {
  toast: (options: ToastOptions) => void;
}

const TOAST_TTL_MS = 4500;
const MAX_VISIBLE_STACK = 3;

const ToastContext = React.createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const [isHovered, setIsHovered] = React.useState(false);
  const nextId = React.useRef(1);
  const hoveredRef = React.useRef(false);

  React.useEffect(() => {
    hoveredRef.current = isHovered;
  }, [isHovered]);

  const dismiss = React.useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Periodic expiration check that pauses while user hovers over the toast stack
  React.useEffect(() => {
    if (items.length === 0) {
      return;
    }
    const timer = setInterval(() => {
      if (hoveredRef.current) {
        return;
      }
      const now = Date.now();
      setItems((prev) => prev.filter((item) => now - item.updatedAt < TOAST_TTL_MS));
    }, 300);
    return () => clearInterval(timer);
  }, [items.length]);

  const toast = React.useCallback((options: ToastOptions) => {
    const now = Date.now();
    const resolvedGroupKey =
      options.groupKey ?? `${options.variant}:${options.title.toLowerCase()}`;

    setItems((prev) => {
      const existingIndex = prev.findIndex((t) => t.groupKey === resolvedGroupKey);
      if (existingIndex !== -1) {
        const existing = prev[existingIndex];
        const nextCount = existing.count + 1;
        const formatter = options.pluralTitle ?? existing.pluralTitle;
        const nextTitle = formatter ? formatter(nextCount) : existing.baseTitle;

        const updated: ToastItem = {
          ...existing,
          title: nextTitle,
          description: options.description ?? existing.description,
          pluralTitle: formatter,
          count: nextCount,
          updatedAt: now,
        };

        // Move updated toast to the front of the stack (index 0 = newest/front)
        const withoutExisting = prev.filter((_, idx) => idx !== existingIndex);
        return [updated, ...withoutExisting].slice(0, 5);
      }

      const created: ToastItem = {
        id: nextId.current++,
        groupKey: resolvedGroupKey,
        title: options.title,
        baseTitle: options.title,
        pluralTitle: options.pluralTitle,
        description: options.description,
        variant: options.variant,
        count: 1,
        updatedAt: now,
      };

      return [created, ...prev].slice(0, 5);
    });
  }, []);

  const visibleItems = items.slice(0, isHovered ? 5 : MAX_VISIBLE_STACK);
  const hiddenCount = Math.max(0, items.length - MAX_VISIBLE_STACK);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {visibleItems.length > 0 && (
        <div
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => {
            setIsHovered(false);
            // Reset timers gently on mouse leave so user can read after unhovering
            const now = Date.now();
            setItems((prev) =>
              prev.map((item) => ({
                ...item,
                updatedAt: Math.max(item.updatedAt, now - TOAST_TTL_MS + 1800),
              }))
            );
          }}
          className="fixed bottom-4 right-4 z-[60] w-[340px] pointer-events-auto"
          aria-live="polite"
        >
          <div className="relative flex flex-col-reverse">
            {visibleItems.map((item, stackIndex) => {
              // stackIndex === 0 is the front/newest toast
              const isFront = stackIndex === 0;
              const collapsedStyle: React.CSSProperties = isHovered
                ? {
                    transform: 'translate3d(0, 0, 0) scale(1)',
                    opacity: 1,
                    zIndex: 50 - stackIndex,
                  }
                : {
                    transform: `translate3d(0, ${-stackIndex * 10}px, 0) scale(${1 - stackIndex * 0.045})`,
                    opacity: isFront ? 1 : stackIndex === 1 ? 0.85 : 0.6,
                    zIndex: 50 - stackIndex,
                  };

              return (
                <div
                  key={item.id}
                  style={collapsedStyle}
                  className={cn(
                    'w-full transition-all duration-200 ease-out origin-bottom',
                    isHovered
                      ? stackIndex > 0
                        ? 'mb-2 relative'
                        : 'relative'
                      : stackIndex === 0
                        ? 'relative'
                        : 'absolute bottom-0 left-0 right-0 pointer-events-none'
                  )}
                >
                  <div
                    className={cn(
                      'flex items-start gap-2.5 rounded-lg border bg-[#111113]/95 backdrop-blur-md p-3.5 shadow-2xl shadow-black/70',
                      item.variant === 'success' && 'border-emerald-500/35',
                      item.variant === 'error' && 'border-red-500/40',
                      item.variant === 'info' && 'border-[#2a2a30]'
                    )}
                  >
                    {item.variant === 'success' && (
                      <CheckCircle2 className="h-4 w-4 text-[#10b981] shrink-0 mt-0.5" />
                    )}
                    {item.variant === 'error' && (
                      <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                    )}
                    {item.variant === 'info' && (
                      <Info className="h-4 w-4 text-zinc-400 shrink-0 mt-0.5" />
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold text-zinc-100 truncate">
                          {item.title}
                        </p>
                        {item.count > 1 && (
                          <span
                            className={cn(
                              'inline-flex h-4 min-w-[1.25rem] items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-semibold',
                              item.variant === 'success' &&
                                'bg-[#10b981]/15 text-[#05d7a0] border border-[#10b981]/30',
                              item.variant === 'error' &&
                                'bg-red-500/15 text-red-300 border border-red-500/30',
                              item.variant === 'info' &&
                                'bg-[#18181b] text-zinc-300 border border-[#2a2a30]'
                            )}
                          >
                            ×{item.count}
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="text-xs text-zinc-400 mt-0.5 line-clamp-2 break-words">
                          {item.description}
                        </p>
                      )}
                      {!isHovered && isFront && visibleItems.length > 1 && (
                        <p className="text-[10px] text-zinc-500 mt-1.5">
                          +{visibleItems.length - 1 + hiddenCount} more notification
                          {visibleItems.length - 1 + hiddenCount > 1 ? 's' : ''} — hover to expand
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => dismiss(item.id)}
                      aria-label="Dismiss notification"
                      className="text-zinc-500 hover:text-zinc-200 transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = React.useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
