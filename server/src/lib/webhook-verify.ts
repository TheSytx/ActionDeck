import crypto from 'node:crypto';

export function verifyGithubWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }

  const prefix = 'sha256=';
  if (!signatureHeader.startsWith(prefix)) {
    return false;
  }

  const providedHex = signatureHeader.slice(prefix.length);
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  const providedBuf = Buffer.from(providedHex, 'utf8');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}
