import crypto from 'node:crypto';
import fs from 'node:fs';
import { env } from '../config/env.js';

let cachedKey: Buffer | null = null;

function resolveMasterSecret(): string {
  if (env.appSecret.length > 0) {
    return env.appSecret;
  }

  if (fs.existsSync(env.secretFilePath)) {
    const existing = fs.readFileSync(env.secretFilePath, 'utf8').trim();
    if (existing.length >= 32) {
      return existing;
    }
  }

  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(env.secretFilePath, `${generated}\n`, { mode: 0o600 });
  return generated;
}

export function getMasterKey(): Buffer {
  if (!cachedKey) {
    const secret = resolveMasterSecret();
    cachedKey = crypto.createHash('sha256').update(secret, 'utf8').digest();
  }
  return cachedKey;
}

export interface EncryptedPayload {
  encrypted: string;
  iv: string;
  authTag: string;
}

export function encryptSecret(plaintext: string): EncryptedPayload {
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encrypted: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decryptSecret(payload: EncryptedPayload): string {
  const key = getMasterKey();
  const iv = Buffer.from(payload.iv, 'base64');
  const authTag = Buffer.from(payload.authTag, 'base64');
  const ciphertext = Buffer.from(payload.encrypted, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function signSessionToken(sessionId: string): string {
  const sig = crypto
    .createHmac('sha256', getMasterKey())
    .update(sessionId)
    .digest('base64url');
  return `${sessionId}.${sig}`;
}

export function verifySignedSessionToken(cookieValue: string): string | null {
  const dotIndex = cookieValue.lastIndexOf('.');
  if (dotIndex <= 0) {
    return null;
  }

  const sessionId = cookieValue.slice(0, dotIndex);
  const providedSig = cookieValue.slice(dotIndex + 1);
  const expectedSig = crypto
    .createHmac('sha256', getMasterKey())
    .update(sessionId)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(a, b)) {
    return null;
  }

  return sessionId;
}

export function generateRandomHex(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}
