import { Router } from 'express';
import { sqlite } from '../db/index.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  try {
    sqlite.prepare('SELECT 1').get();
    res.json({
      status: 'ok',
      service: 'actiondeck',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      error: err instanceof Error ? err.message : 'Database unavailable',
    });
  }
});
