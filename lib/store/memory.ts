import type { OrderRecord, OrderStore } from './types';

/** Serializes async work per key inside one process. */
export class KeyedMutex {
  private tails = new Map<string, Promise<unknown>>();

  run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.tails.get(key) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => undefined);
    this.tails.set(key, tail);
    void tail.then(() => { if (this.tails.get(key) === tail) this.tails.delete(key); });
    return next;
  }
}

const clone = <T>(value: T): T => (value === null ? value : structuredClone(value));

/**
 * In-memory store. Lost on restart and NOT shared between processes or serverless instances, so a webhook
 * handled by one instance is invisible to a success page served by another. Tests and demos only.
 */
export class MemoryOrderStore implements OrderStore {
  private records = new Map<string, OrderRecord>();
  private mutex = new KeyedMutex();

  async get(sessionId: string) {
    return clone(this.records.get(sessionId) ?? null);
  }

  update(sessionId: string, fn: (current: OrderRecord | null) => OrderRecord | null) {
    return this.mutex.run(sessionId, async () => {
      const next = fn(clone(this.records.get(sessionId) ?? null));
      if (next) this.records.set(sessionId, clone(next));
      return clone(this.records.get(sessionId) ?? null);
    });
  }
}
