import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import {
  Activity,
  BarChart3,
  FolderGit2,
  KeyRound,
  LayoutDashboard,
  Play,
  Search,
  Settings,
  Webhook,
  Workflow,
} from 'lucide-react';
import type { PinnedRepositoryDto, WorkflowDto } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDispatchWorkflow: (workflow: WorkflowDto) => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  onDispatchWorkflow,
}: CommandPaletteProps) {
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === 'Escape' && open) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const { data: reposData } = useQuery({
    queryKey: ['repositories'],
    queryFn: () => apiRequest<{ repositories: PinnedRepositoryDto[] }>('/api/repositories'),
    enabled: open,
  });

  const { data: workflowsData } = useQuery({
    queryKey: ['workflows', 'all'],
    queryFn: () => apiRequest<{ workflows: WorkflowDto[] }>('/api/workflows'),
    enabled: open,
  });

  if (!open) {
    return null;
  }

  const go = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 pt-[14vh] px-4 backdrop-blur-[2px]"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-lg border border-[#26262c] bg-[#111113] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <Command label="ActionDeck Command Palette" className="w-full">
          <div className="flex items-center gap-2.5 border-b border-[#222226] px-3.5">
            <Search className="h-4 w-4 text-zinc-500 shrink-0" />
            <Command.Input
              autoFocus
              placeholder="Jump to repositories, workflows, pages, or trigger a run..."
              className="flex h-11 w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            />
            <kbd className="rounded bg-[#18181b] border border-[#26262c] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
              ESC
            </kbd>
          </div>

          <Command.List className="max-h-[360px] overflow-y-auto p-2 text-sm">
            <Command.Empty className="py-8 text-center text-xs text-zinc-500">
              No matching repositories, workflows, or commands found.
            </Command.Empty>

            <Command.Group
              heading="Navigation"
              className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-zinc-500"
            >
              {[
                { label: 'Dashboard', path: '/', icon: LayoutDashboard },
                { label: 'Repositories', path: '/repositories', icon: FolderGit2 },
                { label: 'Workflows', path: '/workflows', icon: Workflow },
                { label: 'Runs', path: '/runs', icon: Activity },
                { label: 'Analytics', path: '/analytics', icon: BarChart3 },
                { label: 'Tokens & Connections', path: '/tokens', icon: KeyRound },
                { label: 'Webhooks', path: '/webhooks', icon: Webhook },
                { label: 'Settings', path: '/settings', icon: Settings },
              ].map((nav) => {
                const Icon = nav.icon;
                return (
                  <Command.Item
                    key={nav.path}
                    value={`navigate ${nav.label}`}
                    onSelect={() => go(nav.path)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-zinc-300 aria-selected:bg-[#18181b] aria-selected:text-white"
                  >
                    <Icon className="h-4 w-4 text-zinc-500" />
                    <span>{nav.label}</span>
                  </Command.Item>
                );
              })}
            </Command.Group>

            {reposData && reposData.repositories.length > 0 && (
              <Command.Group
                heading="Pinned Repositories"
                className="mt-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-zinc-500"
              >
                {reposData.repositories.map((repo) => (
                  <Command.Item
                    key={repo.id}
                    value={`repo ${repo.fullName}`}
                    onSelect={() => go(`/workflows?repoId=${repo.id}`)}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-zinc-300 aria-selected:bg-[#18181b] aria-selected:text-white"
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <FolderGit2 className="h-4 w-4 text-[#10b981] shrink-0" />
                      <span className="truncate">{repo.fullName}</span>
                    </span>
                    <span className="text-xs text-zinc-500 shrink-0">
                      {repo.workflowCount} workflows
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {workflowsData && workflowsData.workflows.length > 0 && (
              <Command.Group
                heading="Trigger Workflows"
                className="mt-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-zinc-500"
              >
                {workflowsData.workflows.map((wf) => (
                  <Command.Item
                    key={wf.id}
                    value={`workflow run ${wf.name} ${wf.repoFullName}`}
                    onSelect={() => {
                      onOpenChange(false);
                      if (wf.supportsDispatch) {
                        onDispatchWorkflow(wf);
                      } else {
                        navigate(`/workflows?repoId=${wf.repoId}`);
                      }
                    }}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-zinc-300 aria-selected:bg-[#18181b] aria-selected:text-white"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Play
                        className={
                          wf.supportsDispatch
                            ? 'h-3.5 w-3.5 text-[#05d7a0] shrink-0'
                            : 'h-3.5 w-3.5 text-zinc-600 shrink-0'
                        }
                      />
                      <span className="truncate">{wf.name}</span>
                      <span className="text-xs text-zinc-500 truncate">{wf.repoFullName}</span>
                    </span>
                    <span className="text-[11px] text-zinc-500 shrink-0">
                      {wf.supportsDispatch ? 'Run' : 'View'}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
