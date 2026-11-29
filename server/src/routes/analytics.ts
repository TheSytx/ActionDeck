import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getAnalyticsOverview } from '../services/analytics.js';

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth);

analyticsRouter.get('/overview', (req, res) => {
  const daysRaw = typeof req.query.days === 'string' ? Number.parseInt(req.query.days, 10) : 30;
  const days = Number.isFinite(daysRaw) && daysRaw >= 1 && daysRaw <= 365 ? daysRaw : 30;
  const data = getAnalyticsOverview(days);
  res.json(data);
});
