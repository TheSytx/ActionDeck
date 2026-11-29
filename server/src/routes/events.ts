import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { sseHub } from '../lib/sse.js';

export const eventsRouter = Router();

eventsRouter.get('/', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const removeClient = sseHub.addClient(res);

  req.on('close', () => {
    removeClient();
  });
});
