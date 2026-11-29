import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { BrandLogo } from '@/components/brand-logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function SetupPage() {
  const queryClient = useQueryClient();
  const [username, setUsername] = React.useState('admin');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [githubToken, setGithubToken] = React.useState('');
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const setupMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          githubToken,
          tokenLabel: 'Primary GitHub PAT',
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['auth-status'] });
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Setup failed');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage('Admin password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }
    if (githubToken.trim().length < 10) {
      setErrorMessage('Please enter a valid GitHub Personal Access Token.');
      return;
    }

    setupMutation.mutate();
  };

  return (
    <div className="min-h-screen bg-[#09090b] flex items-center justify-center p-6">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#111113] border border-[#222226] shadow-lg shadow-black/50">
            <BrandLogo className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Welcome to ActionDeck</h1>
          <p className="text-sm text-zinc-400 max-w-md">
            Create your local administrator account and connect a GitHub Personal Access Token to get started.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Initial Instance Setup</CardTitle>
            <CardDescription>
              Your GitHub token is encrypted at rest using AES-256-GCM inside SQLite.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMessage && (
                <div className="rounded-md border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                  {errorMessage}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="flex h-4 items-center gap-1.5 text-xs font-medium leading-none text-zinc-300">
                  Admin Username
                </label>
                <Input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoComplete="username"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div className="space-y-1.5">
                  <label className="flex h-4 items-center gap-1.5 text-xs font-medium leading-none text-zinc-300">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    <span>Admin Password</span>
                  </label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    required
                    autoComplete="new-password"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="flex h-4 items-center gap-1.5 text-xs font-medium leading-none text-zinc-300">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    <span>Confirm Password</span>
                  </label>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    required
                    autoComplete="new-password"
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="flex h-4 items-center gap-1.5 text-xs font-medium leading-none text-zinc-300">
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#10b981]" />
                  <span>GitHub Personal Access Token (Fine-Grained or Classic)</span>
                </label>
                <Input
                  type="password"
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  placeholder="github_pat_... or ghp_..."
                  required
                  className="font-mono text-xs"
                />
                <div className="rounded-md border border-[#222226] bg-[#09090b] p-3 text-[11px] text-zinc-400 space-y-1">
                  <p className="font-medium text-zinc-300 flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#10b981]" />
                    Recommended Fine-Grained PAT Repository Permissions:
                  </p>
                  <ul className="list-disc list-inside space-y-0.5 text-zinc-400">
                    <li>
                      <code className="text-zinc-200">Actions</code>: Read and write (list runs, logs, dispatch & re-run)
                    </li>
                    <li>
                      <code className="text-zinc-200">Contents</code>: Read-only (parse workflow YAML inputs)
                    </li>
                    <li>
                      <code className="text-zinc-200">Metadata</code>: Read-only (browse repositories)
                    </li>
                  </ul>
                </div>
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={setupMutation.isPending}
              >
                {setupMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying token & initializing...
                  </>
                ) : (
                  'Complete Setup & Connect'
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
