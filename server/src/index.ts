import dns from 'node:dns';
dns.setDefaultResultOrder('ipv4first');

import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { initializeDatabase, sqlite } from './db/index.js';
import { bootstrapFromEnv } from './db/bootstrap.js';
import { getMasterKey } from './lib/crypto.js';
import { sseHub } from './lib/sse.js';
import { startSmartPoller, stopSmartPoller } from './services/sync.js';
import { errorHandler } from './middleware/error-handler.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { dashboardRouter } from './routes/dashboard.js';
import { tokensRouter } from './routes/tokens.js';
import { repositoriesRouter } from './routes/repositories.js';
import { workflowsRouter } from './routes/workflows.js';
import { runsRouter } from './routes/runs.js';
import { analyticsRouter } from './routes/analytics.js';
import { webhooksRouter } from './routes/webhooks.js';
import { settingsRouter } from './routes/settings.js';
import { systemRouter } from './routes/system.js';
import { eventsRouter } from './routes/events.js';

async function main(): Promise<void> {
  // Ensure master encryption key & SQLite schema exist before serving traffic
  getMasterKey();
  initializeDatabase();
  await bootstrapFromEnv();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(cookieParser());

  // Raw body parser specifically for GitHub webhook HMAC-SHA256 verification
  app.use('/api/webhooks/github', express.raw({ type: 'application/json', limit: '2mb' }));

  // Standard JSON parser for all other API routes
  app.use(express.json({ limit: '1mb' }));

  // API routes
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/tokens', tokensRouter);
  app.use('/api/repositories', repositoriesRouter);
  app.use('/api/workflows', workflowsRouter);
  app.use('/api/runs', runsRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/webhooks', webhooksRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/system', systemRouter);
  app.use('/api/events', eventsRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve compiled Vite React client in single-container production mode
  if (fs.existsSync(env.clientDistDir)) {
    app.use(
      express.static(env.clientDistDir, {
        index: false,
        maxAge: '1h',
      })
    );

    app.get('*', (_req, res) => {
      res.sendFile(path.join(env.clientDistDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        name: 'ActionDeck API',
        status: 'running',
        hint: 'Client build not found. Run Vite dev server or npm run build.',
      });
    });
  }

  app.use(errorHandler);

  const server = app.listen(env.port, env.host, () => {
    console.log(`[ActionDeck] Listening on http://${env.host}:${env.port} (${env.nodeEnv})`);
    startSmartPoller();
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`[ActionDeck] Received ${signal}, shutting down gracefully...`);
    stopSmartPoller();
    sseHub.shutdown();
    server.close(() => {
      try {
        sqlite.close();
      } catch {
        // Ignore close error if already closed
      }
      process.exit(0);
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[ActionDeck] Fatal startup error:', err);
  process.exit(1);
});
