import type { PurchasedKey, RevoltMode } from '../revolt-types';

/**
 * One paid Stripe Checkout Session and what we bought from Revolt for it.
 *
 * - `processing`: paid, keys not bought yet (or a transient error; Stripe will redeliver the webhook).
 * - `delivered`: keys bought and stored. Terminal.
 * - `failed`: a non-transient error (low balance, daily cap, config). Stripe keeps redelivering the webhook
 *   for up to 3 days; fix the cause and the next delivery (or a manual "Resend" in Stripe) completes it.
 */
export type FulfillmentStatus = 'processing' | 'delivered' | 'failed';

export interface OrderRecord {
  /** Stripe Checkout Session id (cs_…). Primary key. */
  sessionId: string;
  plan: string;
  quantity: number;
  status: FulfillmentStatus;
  /**
   * Generation of the Idempotency-Key used with Revolt (see idempotencyKeyFor in lib/fulfill.ts).
   * Only advanced after Revolt has recorded a failed order that bought nothing.
   */
  attempt: number;
  livemode: boolean;
  customerEmail: string | null;
  amountTotal: number | null;
  currency: string | null;
  revoltOrderId?: string;
  revoltMode?: RevoltMode;
  keys?: PurchasedKey[];
  lastError?: { code: string; message: string; at: string } | null;
  createdAt: string;
  updatedAt: string;
  deliveredAt?: string;
}

/**
 * Where orders live. Swap the implementation for a real database in production; the rest of the app only
 * talks to this interface (see lib/store/index.ts).
 *
 * `update` MUST be atomic per sessionId (read-modify-write with no interleaving for the same id). In a
 * database use a transaction, a conditional update / compare-and-swap on `updatedAt`, or a row lock.
 */
export interface OrderStore {
  get(sessionId: string): Promise<OrderRecord | null>;
  /**
   * Atomically transforms one record. `fn` gets the current record (or null) and returns the record to save,
   * or null to leave it unchanged. Resolves with the record as stored afterwards (or null if none).
   */
  update(sessionId: string, fn: (current: OrderRecord | null) => OrderRecord | null): Promise<OrderRecord | null>;
}
