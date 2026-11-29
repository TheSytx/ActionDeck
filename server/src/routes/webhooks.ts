import { Router } from 'express';
import { desc } from 'drizzle-orm';
import { z } from 'zod';
import type { WebhookConfigDto } from '@actiondeck/shared';
import { db } from '../db/index.js';
import { webhookDeliveries } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import { deleteSetting, getSetting, setSetting } from '../lib/settings-store.js';
import { generateRandomHex } from '../lib/crypto.js';
import { verifyGithubWebhookSignature } from '../lib/webhook-verify.js';
import {
  upsertRunFromWebhook,
  type GithubWorkflowRunWebhookPayload,
} from '../services/sync.js';
import { appCache } from '../lib/cache.js';
import { sseHub } from '../lib/sse.js';
import { HttpError } from '../middleware/error-handler.js';

export const webhooksRouter = Router();

webhooksRouter.get('/config', requireAuth, (_req, res) => {
  const secret = getSetting('webhook_secret');
  const recent = db
    .select()
    .from(webhookDeliveries)
    .orderBy(desc(webhookDeliveries.receivedAt))
    .limit(20)
    .all();

  const payload: WebhookConfigDto = {
    configured: Boolean(secret && secret.length > 0),
    webhookUrlPath: '/api/webhooks/github',
    hasSecret: Boolean(secret && secret.length > 0),
    recentDeliveries: recent,
  };

  res.json(payload);
});

const updateSecretSchema = z.object({
  secret: z.string().trim().min(16, 'Webhook secret must be at least 16 characters').optional(),
  generate: z.boolean().optional(),
});

webhooksRouter.post('/secret', requireAuth, (req, res, next) => {
  try {
    const body = updateSecretSchema.parse(req.body ?? {});
    const secret = body.generate || !body.secret ? generateRandomHex(24) : body.secret;

    setSetting('webhook_secret', secret, true);
    res.json({
      ok: true,
      secret,
      webhookUrlPath: '/api/webhooks/github',
    });
  } catch (err) {
    next(err);
  }
});

webhooksRouter.delete('/secret', requireAuth, (_req, res) => {
  deleteSetting('webhook_secret');
  res.json({ ok: true });
});

// Public GitHub webhook receiver — requires raw Buffer body for HMAC-SHA256 verification
webhooksRouter.post('/github', (req, res, next) => {
  try {
    const secret = getSetting('webhook_secret');
    if (!secret) {
      throw new HttpError(400, 'Webhook secret is not configured in ActionDeck.');
    }

    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}), 'utf8');

    const signature = req.header('x-hub-signature-256');
    const eventType = req.header('x-github-event') || 'unknown';
    const deliveryId = req.header('x-github-delivery') || generateRandomHex(12);

    const verified = verifyGithubWebhookSignature(rawBody, signature, secret);

    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      throw new HttpError(400, 'Invalid JSON webhook payload.');
    }

    const repoFullName =
      parsedPayload.repository &&
      typeof parsedPayload.repository === 'object' &&
      'full_name' in parsedPayload.repository &&
      typeof (parsedPayload.repository as { full_name?: unknown }).full_name === 'string'
        ? (parsedPayload.repository as { full_name: string }).full_name
        : null;

    const action = typeof parsedPayload.action === 'string' ? parsedPayload.action : null;

    db.insert(webhookDeliveries)
      .values({
        deliveryId,
        eventType,
        repoFullName,
        action,
        verified,
        receivedAt: new Date().toISOString(),
      })
      .onConflictDoNothing()
      .run();

    if (!verified) {
      res.status(401).json({ error: 'Invalid X-Hub-Signature-256 signature.' });
      return;
    }

    if (eventType === 'ping') {
      sseHub.broadcast({
        type: 'webhook-received',
        repoFullName: repoFullName ?? undefined,
        timestamp: new Date().toISOString(),
      });
      res.json({ ok: true, event: 'ping' });
      return;
    }

    if (eventType === 'workflow_run') {
      upsertRunFromWebhook(parsedPayload as GithubWorkflowRunWebhookPayload);
      res.json({ ok: true, handled: true });
      return;
    }

    if (eventType === 'workflow_job') {
      const job = parsedPayload.workflow_job as { run_id?: number } | undefined;
      if (repoFullName && job?.run_id) {
        appCache.invalidatePrefix(`github:jobs:${repoFullName}:${job.run_id}`);
        appCache.invalidatePrefix(`github:job-log:${repoFullName}:`);
        sseHub.broadcast({
          type: 'job-updated',
          repoFullName,
          githubRunId: job.run_id,
          timestamp: new Date().toISOString(),
        });
      }
      res.json({ ok: true, handled: true });
      return;
    }

    res.json({ ok: true, handled: false, event: eventType });
  } catch (err) {
    next(err);
  }
});
