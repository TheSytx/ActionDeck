import { LRUCache } from 'lru-cache';

interface CacheEntry {
  value: unknown;
}

class MemoryCache {
  private readonly store: LRUCache<string, CacheEntry>;

  constructor() {
    this.store = new LRUCache<string, CacheEntry>({
      max: 500,
      ttl: 60_000,
      allowStale: false,
    });
  }

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    return entry ? (entry.value as T) : undefined;
  }

  set<T>(key: string, value: T, ttlMs = 60_000): void {
    this.store.set(key, { value }, { ttl: ttlMs });
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }
}

export const appCache = new MemoryCache();
