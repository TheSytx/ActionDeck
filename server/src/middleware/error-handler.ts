import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.name = 'HttpError';
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    res.status(400).json({
      error: firstIssue ? `${firstIssue.path.join('.') || 'input'}: ${firstIssue.message}` : 'Invalid request payload',
    });
    return;
  }

  if (err && typeof err === 'object' && 'status' in err) {
    const status = Number((err as { status?: unknown }).status);
    const message =
      'message' in err && typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : 'GitHub API request failed';

    if (status === 401) {
      res.status(401).json({ error: 'GitHub token is invalid or expired. Please update your token.' });
      return;
    }
    if (status === 403 && message.toLowerCase().includes('rate limit')) {
      res.status(429).json({ error: 'GitHub API rate limit exceeded. Please wait for reset.' });
      return;
    }
    if (status >= 400 && status < 600) {
      res.status(status).json({ error: message });
      return;
    }
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('[ActionDeck Error]', err);
  res.status(500).json({ error: message });
}
