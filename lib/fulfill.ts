/**
 * Turns one paid Stripe Checkout Session into Revolt keys, exactly once.
 *
 * Called only from the verified Stripe webhook (app/api/stripe-webhook/route.ts). Never from the browser,
 * never from the success redirect.
 *
 * Why this cannot double-buy:
 *   1. The Idempotency-Key sent to Revolt is the Stripe Checkout Session id (`cs_…`). Stripe redelivers
 *      webhooks, sends both `completed` and `async_payment_succeeded`, and may deliver concurrently; every
 *      one of those resolves to the same session id → the same key → Revolt replays the first result.
 *   2. The request body is built from the stored record (not from each event), so it is byte-for-byte the
 *      same on every retry (a different body with the same key would be rejected as IDEMPOTENCY_MISMATCH).
 *   3. A `delivered` record short-circuits before Revolt is called at all.
 *   4. Revolt remembers a FAILED order (INSUFFICIENT_BALANCE, DAILY_CAP_REACHED) under its key and replays
 *      the failure forever, even after you top up. Only in that case, when Revolt has confirmed nothing was
 *      bought, the next attempt uses `<session id>.retry-<n>`. The generation is set (not incremented) to
 *      `failedGeneration + 1`, so concurrent deliveries agree on the next key and at most one key generation
 *      ever buys anything.
 *
 * This module has no `server-only` import and takes its dependencies as arguments so it can be unit tested
 * (test/fulfill.test.ts).
 */
import { RevoltApiError, STORED_FAILURE_CODES, type RevoltMode } from './revolt-types';
import type { RevoltClient } from './revolt';
import type { OrderRecord, OrderStore } from './store/types';

export interface PaidCheckout {
  sessionId: string;
  plan: string;
  quantity: number;
  /** Stripe `session.livemode`. Must match the Revolt key mode (live ↔ rvk_live_, test ↔ rvk_test_). */
  livemode: boolean;
  customerEmail: string | null;
  amountTotal: number | null;
  currency: string | null;
}

export interface FulfillHooks {
  /** Called once when an order first becomes delivered. Send the key by email here (lib/hooks.ts). */
  onDelivered?(record: OrderRecord): Promise<void> | void;
  /** Called on non-transient failures (low balance, daily cap, bad config) so you can react. */
  onFailed?(record: OrderRecord, error: RevoltApiError): Promise<void> | void;
}

export interface FulfillDeps {
  revolt: Pick<RevoltClient, 'createKeys' | 'mode'>;
  store: OrderStore;
  hooks?: FulfillHooks;
  now?: () => Date;
  logger?: Pick<Console, 'error' | 'warn'>;
}

export type FulfillOutcome =
  | { ok: true; record: OrderRecord; alreadyDelivered: boolean }
  | { ok: false; record: OrderRecord; error: RevoltApiError; transient: boolean };

/** Idempotency-Key for generation `attempt` of this session. Generation 0 is the bare session id. */
export function idempotencyKeyFor(sessionId: string, attempt: number): string {
  return attempt === 0 ? sessionId : `${sessionId}.retry-${attempt}`;
}

export async function fulfillPaidCheckout(deps: FulfillDeps, checkout: PaidCheckout): Promise<FulfillOutcome> {
  const { store, revolt } = deps;
  const now = () => (deps.now?.() ?? new Date()).toISOString();
  const logger = deps.logger ?? console;

  // 1. Create the record on first sight; keep the existing one (plan, quantity, attempt) on redeliveries.
  const record = (await store.update(checkout.sessionId, current => current ?? {
    sessionId: checkout.sessionId,
    plan: checkout.plan,
    quantity: checkout.quantity,
    status: 'processing',
    attempt: 0,
    livemode: checkout.livemode,
    customerEmail: checkout.customerEmail,
    amountTotal: checkout.amountTotal,
    currency: checkout.currency,
    lastError: null,
    createdAt: now(),
    updatedAt: now(),
  }))!;

  if (record.status === 'delivered') return { ok: true, record, alreadyDelivered: true };

  // 2. Never sell TEST keys for real money, and never spend real balance on Stripe test payments.
  const expected: RevoltMode = record.livemode ? 'live' : 'test';
  if (revolt.mode !== expected) {
    const error = new RevoltApiError({
      status: 0,
      code: 'MODE_MISMATCH',
      message: `Stripe ${record.livemode ? 'live' : 'test'} payment but REVOLT_API_KEY is a ${revolt.mode} key. Use rvk_live_ with sk_live_ and rvk_test_ with sk_test_.`,
    });
    return fail(record.attempt, error);
  }

  // 3. Buy. Same session → same key → same body, so any repeat is answered from Revolt's idempotency store.
  const usedAttempt = record.attempt;
  try {
    const result = await revolt.createKeys(
      { plan: record.plan, quantity: record.quantity, customerRef: record.sessionId },
      { idempotencyKey: idempotencyKeyFor(record.sessionId, usedAttempt) },
    );
    let transitioned = false;
    const saved = (await store.update(record.sessionId, current => {
      if (current?.status === 'delivered') return null; // a concurrent delivery got there first
      transitioned = true;
      return {
        ...(current ?? record),
        status: 'delivered',
        keys: result.keys,
        revoltOrderId: result.orderId,
        revoltMode: result.mode,
        lastError: null,
        deliveredAt: now(),
        updatedAt: now(),
      };
    }))!;
    if (transitioned && deps.hooks?.onDelivered) {
      try { await deps.hooks.onDelivered(saved); } catch (error) {
        // The key is stored and shown on the success page; a failed email must not make Stripe retry.
        logger.error(`[fulfill] onDelivered hook failed for ${saved.sessionId}:`, error);
      }
    }
    return { ok: true, record: saved, alreadyDelivered: !transitioned };
  } catch (error) {
    if (!(error instanceof RevoltApiError)) throw error;
    return fail(usedAttempt, error);
  }

  async function fail(usedAttempt: number, error: RevoltApiError): Promise<FulfillOutcome> {
    const transient = error.transient;
    const saved = (await store.update(record.sessionId, current => {
      const base = current ?? record;
      if (base.status === 'delivered') return null;
      return {
        ...base,
        status: transient ? 'processing' : 'failed',
        // Revolt stored a failed order under this key: the next try needs the next generation.
        attempt: STORED_FAILURE_CODES.has(error.code) ? Math.max(base.attempt, usedAttempt + 1) : base.attempt,
        lastError: { code: error.code, message: error.message, at: now() },
        updatedAt: now(),
      };
    }))!;
    if (saved.status === 'delivered') return { ok: true, record: saved, alreadyDelivered: true };
    logger.warn(`[fulfill] ${saved.sessionId}: Revolt ${error.code} (${transient ? 'transient' : 'needs attention'}); Stripe will redeliver`);
    if (!transient && deps.hooks?.onFailed) {
      try { await deps.hooks.onFailed(saved, error); } catch (hookError) {
        logger.error(`[fulfill] onFailed hook failed for ${saved.sessionId}:`, hookError);
      }
    }
    return { ok: false, record: saved, error, transient };
  }
}
