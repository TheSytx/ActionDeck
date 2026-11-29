import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { GithubTokenSummary, RateLimitInfo } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { usePageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';

export function TokensPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [label, setLabel] = React.useState('Primary GitHub PAT');
  const [token, setToken] = React.useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['tokens'],
    queryFn: () =>
      apiRequest<{ tokens: GithubTokenSummary[]; rateLimit: RateLimitInfo | null }>(
        '/api/tokens'
      ),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/tokens', {
        method: 'POST',
        body: JSON.stringify({ label, token }),
      }),
    onSuccess: () => {
      setToken('');
      toast({
        variant: 'success',
        title: 'GitHub token updated',
        description: 'Encrypted with AES-256-GCM and verified against GitHub API.',
      });
      queryClient.invalidateQueries({ queryKey: ['tokens'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['auth-status'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Token verification failed',
        description: err instanceof Error ? err.message : 'Unable to verify token',
      });
    },
  });

  const testMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ ok: boolean; githubLogin: string }>('/api/tokens/test', {
        method: 'POST',
      }),
    onSuccess: (res) => {
      toast({
        variant: 'success',
        title: 'Connection healthy',
        description: `Authenticated as @${res.githubLogin}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['tokens'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Connection check failed',
        description: err instanceof Error ? err.message : 'GitHub token check failed',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/api/tokens/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast({
        variant: 'info',
        title: 'Token removed',
        description: 'Stored token deleted from SQLite.',
      });
      queryClient.invalidateQueries({ queryKey: ['tokens'] });
    },
  });

  usePageHeader(
    [{ label: 'Manage' }, { label: 'Tokens & Connections' }],
    <Button
      variant="outline"
      size="sm"
      onClick={() => testMutation.mutate()}
      disabled={testMutation.isPending}
    >
      <RefreshCw className={`h-3.5 w-3.5 ${testMutation.isPending ? 'animate-spin' : ''}`} />
      Test Connection
    </Button>,
    [testMutation.isPending]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (token.trim().length < 10) {
      return;
    }
    saveMutation.mutate();
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">
          Tokens & Connections
        </h1>
        <p className="text-xs text-zinc-400 mt-1">
          Manage your encrypted GitHub Personal Access Token used to query Actions and trigger workflows.
        </p>
      </div>

      {/* Active & stored tokens */}
      <Card>
        <CardHeader>
          <CardTitle>Connected GitHub Credentials</CardTitle>
          <CardDescription>
            Tokens are stored encrypted at rest using AES-256-GCM and never returned in plaintext.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
              Loading credentials...
            </div>
          ) : !data || data.tokens.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              No GitHub tokens configured yet. Add one below to connect.
            </div>
          ) : (
            <div className="divide-y divide-[#222226]">
              {data.tokens.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="flex items-center gap-3">
                    {item.githubAvatarUrl ? (
                      <img
                        src={item.githubAvatarUrl}
                        alt={item.githubLogin || 'GitHub'}
                        className="h-9 w-9 rounded-full border border-[#26262b]"
                      />
                    ) : (
                      <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#26262b] bg-[#18181b]">
                        <KeyRound className="h-4 w-4 text-zinc-400" />
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-zinc-100">{item.label}</span>
                        {item.isActive && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#10b981]/35 bg-[#10b981]/10 px-2 py-0.5 text-[10px] font-medium text-[#05d7a0]">
                            <CheckCircle2 className="h-3 w-3" />
                            Active
                          </span>
                        )}
                        <span className="rounded border border-[#26262b] bg-[#09090b] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                          {item.tokenType}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        GitHub account:{' '}
                        <span className="font-mono text-zinc-200">
                          @{item.githubLogin || 'unknown'}
                        </span>
                        {' · '}verified {formatRelativeTime(item.lastVerifiedAt)}
                      </p>
                    </div>
                  </div>

                  {!item.isActive && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteMutation.mutate(item.id)}
                      className="text-zinc-400 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Replace / add new token */}
      <Card>
        <CardHeader>
          <CardTitle>Rotate or Connect GitHub PAT</CardTitle>
          <CardDescription>
            Saving a new token verifies it immediately and promotes it as the active connection.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Label</label>
                <Input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  Personal Access Token
                </label>
                <Input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="github_pat_... or ghp_..."
                  required
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="rounded-md border border-[#222226] bg-[#09090b] p-3.5 text-xs text-zinc-400 space-y-1">
              <p className="font-medium text-zinc-200 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#10b981]" />
                Required Fine-Grained PAT Scopes
              </p>
              <p>
                Grant <code className="text-zinc-200">Actions: Read and write</code>,{' '}
                <code className="text-zinc-200">Contents: Read-only</code>, and{' '}
                <code className="text-zinc-200">Metadata: Read-only</code> for the repositories you plan to pin.
              </p>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  'Verify & Connect Token'
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
