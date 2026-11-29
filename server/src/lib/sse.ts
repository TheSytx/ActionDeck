import type { Response } from 'express';
import type { SseEventPayload } from '@actiondeck/shared';

interface SseClient {
  id: number;
  res: Response;
}

class SseHub {
  private clients = new Map<number, SseClient>();
  private nextId = 1;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.heartbeatTimer = setInterval(() => {
      if (this.clients.size === 0) {
        return;
      }
      this.broadcast({
        type: 'heartbeat',
        timestamp: new Date().toISOString(),
      });
    }, 25_000);
    this.heartbeatTimer.unref();
  }

  addClient(res: Response): () => void {
    const id = this.nextId++;
    this.clients.set(id, { id, res });

    this.sendToClient(res, {
      type: 'connected',
      timestamp: new Date().toISOString(),
    });

    return () => {
      this.clients.delete(id);
    };
  }

  broadcast(payload: SseEventPayload): void {
    const serialized = `event: ${payload.type}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const [id, client] of this.clients.entries()) {
      try {
        client.res.write(serialized);
      } catch {
        this.clients.delete(id);
      }
    }
  }

  get clientCount(): number {
    return this.clients.size;
  }

  shutdown(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const client of this.clients.values()) {
      try {
        client.res.end();
      } catch {
        // Ignore already-closed connections during shutdown
      }
    }
    this.clients.clear();
  }

  private sendToClient(res: Response, payload: SseEventPayload): void {
    res.write(`event: ${payload.type}\ndata: ${JSON.stringify(payload)}\n\n`);
  }
}

export const sseHub = new SseHub();
