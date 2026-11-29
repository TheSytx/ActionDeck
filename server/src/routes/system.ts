import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getSystemVersionInfo } from '../services/version.js';

export const systemRouter = Router();

systemRouter.use(requireAuth);

systemRouter.get('/version', async (req, res, next) => {
  try {
    const force = req.query.force === 'true';
    const info = await getSystemVersionInfo(force);
    res.json(info);
  } catch (err) {
    next(err);
  }
});
