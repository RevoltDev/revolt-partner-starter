import 'server-only';
import path from 'node:path';
import { FileOrderStore } from './file';
import { MemoryOrderStore } from './memory';
import type { OrderStore } from './types';

export type { OrderRecord, OrderStore, FulfillmentStatus } from './types';

/**
 * The app's order store, chosen by ORDER_STORE (file | memory). To use a database, write a class that
 * implements OrderStore (lib/store/types.ts) and return it here. Read the limits in file.ts first.
 */
function createStore(): OrderStore {
  const kind = (process.env.ORDER_STORE || 'file').toLowerCase();
  if (kind === 'memory') return new MemoryOrderStore();
  if (kind === 'file') {
    // turbopackIgnore: the path is chosen at runtime; don't trace the whole project into the server bundle.
    return new FileOrderStore(path.resolve(/*turbopackIgnore: true*/ process.env.ORDER_STORE_FILE || '.data/orders.json'));
  }
  throw new Error(`Unknown ORDER_STORE "${kind}". Use "file" or "memory", or plug in your own OrderStore in lib/store/index.ts.`);
}

// Kept on globalThis so dev hot-reload does not create a second store (and a second lock).
const g = globalThis as typeof globalThis & { __orderStore?: OrderStore };

export function orderStore(): OrderStore {
  g.__orderStore ??= createStore();
  return g.__orderStore;
}
