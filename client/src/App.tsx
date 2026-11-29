import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import type { AuthStatusResponse } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { useSseConnection } from '@/lib/sse-client';
import { BrandLogo } from '@/components/brand-logo';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ToastProvider } from '@/components/ui/toast';
import { AppShell } from '@/components/layout/app-shell';
import { SetupPage } from '@/pages/setup-page';
import { LoginPage } from '@/pages/login-page';
import { DashboardPage } from '@/pages/dashboard-page';
import { RepositoriesPage } from '@/pages/repositories-page';
import { WorkflowsPage } from '@/pages/workflows-page';
import { RunsPage } from '@/pages/runs-page';
import { RunDetailPage } from '@/pages/run-detail-page';
import { AnalyticsPage } from '@/pages/analytics-page';
import { TokensPage } from '@/pages/tokens-page';
import { WebhooksPage } from '@/pages/webhooks-page';
import { SettingsPage } from '@/pages/settings-page';

function AppRoutes() {
  const queryClient = useQueryClient();

  const { data: authStatus, isLoading } = useQuery({
    queryKey: ['auth-status'],
    queryFn: () => apiRequest<AuthStatusResponse>('/api/auth/status'),
    retry: false,
  });

  const isAuthenticated = Boolean(authStatus && !authStatus.needsSetup && authStatus.authenticated);
  const { connected: sseConnected } = useSseConnection(isAuthenticated);

  const logoutMutation = useMutation({
    mutationFn: () => apiRequest('/api/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      queryClient.clear();
      queryClient.invalidateQueries({ queryKey: ['auth-status'] });
    },
  });

  if (isLoading || !authStatus) {
    return (
      <div className="min-h-screen bg-[#09090b] flex flex-col items-center justify-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#111113] border border-[#222226]">
          <BrandLogo className="h-8 w-8" />
        </div>
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#10b981]" />
          <span>Starting ActionDeck...</span>
        </div>
      </div>
    );
  }

  if (authStatus.needsSetup) {
    return (
      <Routes>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="*" element={<Navigate to="/setup" replace />} />
      </Routes>
    );
  }

  if (!authStatus.authenticated) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route
        element={
          <AppShell
            username={authStatus.user?.username ?? 'admin'}
            sseConnected={sseConnected}
            onLogout={() => logoutMutation.mutate()}
          />
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/repositories" element={<RepositoriesPage />} />
        <Route path="/workflows" element={<WorkflowsPage />} />
        <Route path="/runs" element={<RunsPage />} />
        <Route path="/runs/:id" element={<RunDetailPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/tokens" element={<TokensPage />} />
        <Route path="/webhooks" element={<WebhooksPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <TooltipProvider delayDuration={200}>
      <ToastProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </ToastProvider>
    </TooltipProvider>
  );
}
