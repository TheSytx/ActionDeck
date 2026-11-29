import * as React from 'react';
import { Outlet } from 'react-router-dom';
import type { WorkflowDto } from '@actiondeck/shared';
import { cn } from '@/lib/utils';
import { Sidebar } from './sidebar';
import { Topbar, type BreadcrumbItem } from './topbar';
import { CommandPalette } from './command-palette';
import { DispatchModal } from '@/components/dispatch-modal';

interface PageHeaderContextValue {
  setHeader: (breadcrumbs: BreadcrumbItem[], actions?: React.ReactNode) => void;
  openDispatchModal: (workflow: WorkflowDto) => void;
}

const PageHeaderContext = React.createContext<PageHeaderContextValue | null>(null);

export function usePageHeader(
  breadcrumbs: BreadcrumbItem[],
  actions?: React.ReactNode,
  deps: React.DependencyList = []
) {
  const ctx = React.useContext(PageHeaderContext);
  React.useEffect(() => {
    ctx?.setHeader(breadcrumbs, actions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, JSON.stringify(breadcrumbs), ...deps]);
}

export function useDispatchModal() {
  const ctx = React.useContext(PageHeaderContext);
  if (!ctx) {
    throw new Error('useDispatchModal must be used inside AppShell');
  }
  return ctx.openDispatchModal;
}

interface AppShellProps {
  username: string;
  sseConnected: boolean;
  onLogout: () => void;
}

export function AppShell({ username, sseConnected, onLogout }: AppShellProps) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [commandOpen, setCommandOpen] = React.useState(false);
  const [breadcrumbs, setBreadcrumbs] = React.useState<BreadcrumbItem[]>([
    { label: 'Workspace' },
  ]);
  const [actions, setActions] = React.useState<React.ReactNode>(null);
  const [dispatchWorkflow, setDispatchWorkflow] = React.useState<WorkflowDto | null>(null);

  const setHeader = React.useCallback(
    (nextBreadcrumbs: BreadcrumbItem[], nextActions?: React.ReactNode) => {
      setBreadcrumbs(nextBreadcrumbs);
      setActions(nextActions ?? null);
    },
    []
  );

  const openDispatchModal = React.useCallback((workflow: WorkflowDto) => {
    setDispatchWorkflow(workflow);
  }, []);

  const contextValue = React.useMemo(
    () => ({ setHeader, openDispatchModal }),
    [setHeader, openDispatchModal]
  );

  return (
    <PageHeaderContext.Provider value={contextValue}>
      <div className="min-h-screen bg-[#09090b] text-zinc-100">
        <Sidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((prev) => !prev)}
          onOpenCommandPalette={() => setCommandOpen(true)}
          username={username}
          sseConnected={sseConnected}
          onLogout={onLogout}
        />

        <div
          className={cn(
            'flex min-h-screen flex-col transition-all duration-200',
            collapsed ? 'pl-[60px]' : 'pl-[244px]'
          )}
        >
          <Topbar breadcrumbs={breadcrumbs} actions={actions} />
          <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
            <Outlet />
          </main>
        </div>

        <CommandPalette
          open={commandOpen}
          onOpenChange={setCommandOpen}
          onDispatchWorkflow={openDispatchModal}
        />

        <DispatchModal
          workflow={dispatchWorkflow}
          onClose={() => setDispatchWorkflow(null)}
        />
      </div>
    </PageHeaderContext.Provider>
  );
}
