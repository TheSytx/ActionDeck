import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { appSettings } from '../db/schema.js';
import { decryptSecret, encryptSecret } from './crypto.js';

export function getSetting(key: string): string | null {
  const row = db.select().from(appSettings).where(eq(appSettings.key, key)).get();
  if (!row) {
    return null;
  }

  if (row.isEncrypted) {
    if (!row.iv || !row.authTag) {
      return null;
    }
    return decryptSecret({
      encrypted: row.value,
      iv: row.iv,
      authTag: row.authTag,
    });
  }

  return row.value;
}

export function setSetting(key: string, value: string, encrypt = false): void {
  const now = new Date().toISOString();
  if (encrypt) {
    const encrypted = encryptSecret(value);
    db.insert(appSettings)
      .values({
        key,
        value: encrypted.encrypted,
        isEncrypted: true,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: encrypted.encrypted,
          isEncrypted: true,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          updatedAt: now,
        },
      })
      .run();
    return;
  }

  db.insert(appSettings)
    .values({
      key,
      value,
      isEncrypted: false,
      iv: null,
      authTag: null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value,
        isEncrypted: false,
        iv: null,
        authTag: null,
        updatedAt: now,
      },
    })
    .run();
}

export function deleteSetting(key: string): void {
  db.delete(appSettings).where(eq(appSettings.key, key)).run();
}

export function getActivePollIntervalSec(): number {
  const raw = getSetting('active_poll_interval_sec');
  const parsed = raw ? Number.parseInt(raw, 10) : 10;
  return Number.isFinite(parsed) && parsed >= 5 && parsed <= 120 ? parsed : 10;
}

export function getIdlePollIntervalSec(): number {
  const raw = getSetting('idle_poll_interval_sec');
  const parsed = raw ? Number.parseInt(raw, 10) : 60;
  return Number.isFinite(parsed) && parsed >= 15 && parsed <= 600 ? parsed : 60;
}
