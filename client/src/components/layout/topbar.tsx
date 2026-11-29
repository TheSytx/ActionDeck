import * as React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

interface TopbarProps {
  breadcrumbs: BreadcrumbItem[];
  actions?: React.ReactNode;
}

export function Topbar({ breadcrumbs, actions }: TopbarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#222226] bg-[#09090b]/90 px-6 backdrop-blur-md">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 min-w-0 text-sm">
        {breadcrumbs.map((crumb, idx) => {
          const isLast = idx === breadcrumbs.length - 1;
          return (
            <React.Fragment key={`${crumb.label}-${idx}`}>
              {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-zinc-600 shrink-0" />}
              {crumb.to && !isLast ? (
                <Link
                  to={crumb.to}
                  className="text-zinc-400 hover:text-zinc-100 transition-colors truncate"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span className={isLast ? 'font-medium text-zinc-100 truncate' : 'text-zinc-400 truncate'}>
                  {crumb.label}
                </span>
              )}
            </React.Fragment>
          );
        })}
      </nav>

      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </header>
  );
}
