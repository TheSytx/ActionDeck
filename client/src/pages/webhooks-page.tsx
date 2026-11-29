import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  ShieldAlert,
  Trash2,
  Webhook,
} from 'lucide-react';
import type { WebhookConfigDto } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { usePageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';

export function WebhooksPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [revealedSecret, setRevealedSecret] = React.useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['webhooks'],
    queryFn: () => apiRequest<WebhookConfigDto>('/api/webhooks/config'),
  });

  const generateSecretMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ ok: boolean; secret: string }>('/api/webhooks/secret', {
        method: 'POST',
        body: JSON.stringify({ generate: true }),
      }),
    onSuccess: (res) => {
      setRevealedSecret(res.secret);
      toast({
        variant: 'success',
        title: 'Webhook secret generated',
        description: 'Copy this secret into your GitHub repository or organization webhook settings.',
      });
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Failed to generate secret',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  const disableMutation = useMutation({
    mutationFn: () => apiRequest('/api/webhooks/secret', { method: 'DELETE' }),
    onSuccess: () => {
      setRevealedSecret(null);
      toast({
        variant: 'info',
        title: 'Webhook disabled',
        description: 'ActionDeck will rely on smart background polling.',
      });
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
  });

  usePageHeader(
    [{ label: 'Manage' }, { label: 'Webhooks' }],
    <Button
      size="sm"
      onClick={() => generateSecretMutation.mutate()}
      disabled={generateSecretMutation.isPending}
    >
      {generateSecretMutation.isPending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <KeyRound className="h-3.5 w-3.5" />
      )}
      {data?.configured ? 'Rotate Secret' : 'Generate Secret'}
    </Button>,
    [data?.configured, generateSecretMutation.isPending]
  );

  const fullEndpointUrl = `${window.location.origin}${data?.webhookUrlPath ?? '/api/webhooks/github'}`;

  const copyText = async (value: string, label: string) => {
    await navigator.clipboard.writeText(value);
    toast({
      variant: 'success',
      title: `${label} copied`,
      description: 'Copied to clipboard.',
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">GitHub Webhooks</h1>
        <p className="text-xs text-zinc-400 mt-1">
          Optional real-time push updates via HMAC-SHA256 verified webhooks. When not configured, ActionDeck seamlessly uses smart background polling.
        </p>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Webhook className="h-4 w-4 text-[#05d7a0]" />
              Webhook Endpoint Configuration
            </CardTitle>
            <CardDescription className="mt-1">
              Subscribe to <code className="text-zinc-200">workflow_run</code> and{' '}
              <code className="text-zinc-200">workflow_job</code> events with{' '}
              <code className="text-zinc-200">application/json</code> content type.
            </CardDescription>
          </div>
          {data?.configured && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => disableMutation.mutate()}
              disabled={disableMutation.isPending}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Disable
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">Payload URL</label>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-md border border-[#222226] bg-[#09090b] px-3 py-2 font-mono text-xs text-zinc-200 truncate">
                {fullEndpointUrl}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyText(fullEndpointUrl, 'Payload URL')}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">
              Signing Secret (<code className="font-mono">X-Hub-Signature-256</code>)
            </label>
            {revealedSecret ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-md border border-[#10b981]/40 bg-[#10b981]/5 px-3 py-2 font-mono text-xs text-[#05d7a0] break-all">
                    {revealedSecret}
                  </code>
                  <Button
                    size="sm"
                    onClick={() => copyText(revealedSecret, 'Webhook secret')}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Secret
                  </Button>
                </div>
                <p className="text-[11px] text-amber-300">
                  Store this secret in GitHub now. It is encrypted in SQLite and will not be shown again after leaving this page.
                </p>
              </div>
            ) : data?.configured ? (
              <div className="flex items-center gap-2 rounded-md border border-[#222226] bg-[#09090b] px-3 py-2 text-xs text-zinc-300">
                <CheckCircle2 className="h-4 w-4 text-[#10b981]" />
                <span>Webhook secret is active and encrypted in SQLite.</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-md border border-[#222226] bg-[#09090b] px-3 py-2 text-xs text-zinc-400">
                <ShieldAlert className="h-4 w-4 text-zinc-500" />
                <span>
                  No secret configured yet. Click <strong className="text-zinc-200">Generate Secret</strong> to enable instant webhook ingestion.
                </span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Recent deliveries */}
      <Card>
        <CardHeader className="py-3.5">
          <CardTitle>Recent Deliveries</CardTitle>
        </CardHeader>
        {isLoading ? (
          <CardContent className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
            Loading delivery log...
          </CardContent>
        ) : !data || data.recentDeliveries.length === 0 ? (
          <CardContent className="py-10 text-center text-xs text-zinc-500">
            No webhook deliveries received yet.
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#222226] text-zinc-500">
                  <th className="px-5 py-2.5">Event</th>
                  <th className="px-4 py-2.5">Repository</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Signature</th>
                  <th className="px-5 py-2.5 text-right">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222226]">
                {data.recentDeliveries.map((d) => (
                  <tr key={d.id} className="hover:bg-[#18181b]">
                    <td className="px-5 py-2.5 font-mono text-zinc-200">{d.eventType}</td>
                    <td className="px-4 py-2.5 font-mono text-zinc-300">
                      {d.repoFullName || '-'}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-400">{d.action || '-'}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={
                          d.verified ? 'text-[#10b981] font-medium' : 'text-red-400 font-medium'
                        }
                      >
                        {d.verified ? 'Verified' : 'Invalid'}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 text-right text-zinc-400">
                      {formatRelativeTime(d.receivedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
