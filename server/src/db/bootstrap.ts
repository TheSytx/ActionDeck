import bcrypt from 'bcryptjs';
import { db } from './index.js';
import { users } from './schema.js';
import { env } from '../config/env.js';
import { getActiveTokenRecord, verifyAndSaveToken } from '../services/github.js';
import { getSetting, setSetting } from '../lib/settings-store.js';

export async function bootstrapFromEnv(): Promise<void> {
  const existingUser = db.select().from(users).limit(1).get();

  if (!existingUser && env.initialAdminPassword.length >= 8) {
    const now = new Date().toISOString();
    const passwordHash = await bcrypt.hash(env.initialAdminPassword, 12);
    db.insert(users)
      .values({
        username: 'admin',
        passwordHash,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    console.log('[Bootstrap] Admin user initialized from ADMIN_PASSWORD environment variable.');
  }

  if (!getActiveTokenRecord() && env.initialGithubToken.length > 0) {
    try {
      await verifyAndSaveToken(env.initialGithubToken, 'Environment Token');
      console.log('[Bootstrap] GitHub PAT verified and encrypted from GITHUB_TOKEN.');
    } catch (err) {
      console.warn('[Bootstrap] GITHUB_TOKEN could not be verified at startup:', err);
    }
  }

  if (!getSetting('webhook_secret') && env.initialWebhookSecret.length > 0) {
    setSetting('webhook_secret', env.initialWebhookSecret, true);
    console.log('[Bootstrap] GitHub webhook secret configured from GITHUB_WEBHOOK_SECRET.');
  }
}
