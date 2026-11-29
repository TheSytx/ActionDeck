import { Link, NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  FolderGit2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Webhook,
  Workflow,
} from 'lucide-react';
import type { SystemVersionDto } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { cn } from '@/lib/utils';
import { BrandLogo } from '@/components/brand-logo';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenCommandPalette: () => void;
  username: string;
  sseConnected: boolean;
  onLogout: () => void;
}

const WORKSPACE_NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/repositories', label: 'Repositories', icon: FolderGit2 },
  { to: '/workflows', label: 'Workflows', icon: Workflow },
  { to: '/runs', label: 'Runs', icon: Activity },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
];

const MANAGE_NAV = [
  { to: '/tokens', label: 'Tokens & Connections', icon: KeyRound },
  { to: '/webhooks', label: 'Webhooks', icon: Webhook },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  collapsed,
  onToggleCollapse,
  onOpenCommandPalette,
  username,
  sseConnected,
  onLogout,
}: SidebarProps) {
  const { data: versionInfo } = useQuery({
    queryKey: ['system-version'],
    queryFn: () => apiRequest<SystemVersionDto>('/api/system/version'),
    staleTime: 1000 * 60 * 30,
    retry: false,
  });

  const displayVersion = versionInfo?.currentVersion
    ? `v${versionInfo.currentVersion}`
    : 'v1.0.0';
  const hasUpdate = Boolean(versionInfo?.updateAvailable && versionInfo.latestVersion);

  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-30 flex flex-col border-r border-[#222226] bg-[#0b0b0d] transition-all duration-200',
        collapsed ? 'w-[60px]' : 'w-[244px]'
      )}
    >
      {/* Brand header */}
      <div className="flex h-14 items-center gap-2.5 px-3.5 border-b border-[#222226]">
        <Link
          to="/"
          className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#111113] border border-[#222226] hover:border-[#2e2e34] transition-colors"
          title="ActionDeck"
        >
          <BrandLogo className="h-5 w-5" />
          {collapsed && hasUpdate && (
            <span
              className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#05d7a0] shadow-[0_0_6px_#05d7a0]"
              aria-label="Update available"
            />
          )}
        </Link>
        {!collapsed && (
          <div className="flex items-center gap-2 min-w-0">
            <Link to="/" className="text-sm font-bold tracking-tight text-white">
              ActionDeck
            </Link>
            {hasUpdate ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    to="/settings"
                    className="inline-flex items-center gap-1.5 rounded px-1 py-0.5 font-mono text-[11px] text-zinc-400 hover:bg-[#18181b] hover:text-zinc-200 transition-colors"
                  >
                    <span>{displayVersion}</span>
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#05d7a0] opacity-75" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#05d7a0] shadow-[0_0_6px_#05d7a0]" />
                    </span>
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right">
                  Update available: <span className="font-mono text-[#05d7a0]">v{versionInfo?.latestVersion}</span> — open Settings for details
                </TooltipContent>
              </Tooltip>
            ) : (
              <span className="text-[11px] font-mono text-zinc-500">{displayVersion}</span>
            )}
          </div>
        )}
      </div>

      {/* Ctrl+K Search trigger */}
      <div className="p-2.5">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className={cn(
            'flex w-full items-center rounded-md border border-[#222226] bg-[#111113] text-xs text-zinc-400 hover:border-[#2e2e34] hover:text-zinc-200 transition-colors focus-emerald',
            collapsed ? 'h-9 justify-center px-0' : 'h-8 justify-between px-2.5'
          )}
          title="Search (Ctrl+K)"
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-zinc-500" />
            {!collapsed && <span>Search</span>}
          </span>
          {!collapsed && (
            <kbd className="rounded bg-[#18181b] border border-[#26262c] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
              Ctrl+K
            </kbd>
          )}
        </button>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-2 py-1 space-y-5">
        <div>
          {!collapsed && (
            <p className="px-2.5 pb-1.5 text-[11px] font-medium text-zinc-500">Workspace</p>
          )}
          <div className="space-y-0.5">
            {WORKSPACE_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors',
                      collapsed && 'justify-center px-0',
                      isActive
                        ? 'bg-[#18181b] text-white border border-[#26262b]'
                        : 'text-zinc-400 hover:bg-[#141417] hover:text-zinc-100 border border-transparent'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-[#05d7a0]' : 'text-zinc-500'
                        )}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </div>

        <div>
          {!collapsed && (
            <p className="px-2.5 pb-1.5 text-[11px] font-medium text-zinc-500">Manage</p>
          )}
          <div className="space-y-0.5">
            {MANAGE_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors',
                      collapsed && 'justify-center px-0',
                      isActive
                        ? 'bg-[#18181b] text-white border border-[#26262b]'
                        : 'text-zinc-400 hover:bg-[#141417] hover:text-zinc-100 border border-transparent'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-[#05d7a0]' : 'text-zinc-500'
                        )}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Live SSE indicator + User footer */}
      <div className="border-t border-[#222226] p-2.5 space-y-2">
        {!collapsed && (
          <div className="flex items-center justify-between px-2 py-1 rounded-md bg-[#111113] border border-[#222226]">
            <span className="flex items-center gap-2 text-[11px] text-zinc-400">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  sseConnected
                    ? 'bg-[#10b981] shadow-[0_0_6px_#10b981]'
                    : 'bg-zinc-600'
                )}
              />
              {sseConnected ? 'Live stream active' : 'Reconnecting...'}
            </span>
          </div>
        )}

        <div
          className={cn(
            'flex items-center gap-2',
            collapsed ? 'flex-col' : 'justify-between'
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#18181b] border border-[#27272d] text-xs font-semibold text-zinc-200 uppercase">
              {username.slice(0, 1)}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-xs font-medium text-zinc-200 truncate">{username}</p>
                <p className="text-[10px] text-zinc-500">Administrator</p>
              </div>
            )}
          </div>

          <div className={cn('flex items-center gap-1', collapsed && 'flex-col')}>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-[#18181b] hover:text-zinc-200 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-[#18181b] hover:text-zinc-200 transition-colors"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              ) : (
                <PanelLeftClose className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
