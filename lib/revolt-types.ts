/**
 * Types and errors for the Revolt Partner API (https://api.revolt.ly/v1/partner).
 * Kept free of `server-only` so tests and type imports can use it; the client itself is lib/revolt.ts.
 * All money is integer USD cents.
 */

export type RevoltMode = 'live' | 'test';

export interface CatalogPlan { plan: string; label: string; durationMs: number; priceCents: number }
export interface Catalog { currency: 'usd'; keys: CatalogPlan[]; extensions: CatalogPlan[] }

export interface Balance {
  prepaidCents: number;
  prepaidHeldCents: number;
  earningsPendingCents: number;
  earningsAvailableCents: number;
}

export interface PartnerMe {
  slug: string;
  name: string;
  status: 'pending' | 'active' | 'suspended' | 'closed';
  mode: RevoltMode;
  keyPrefix: string;
  limits: { dailyKeySpendCents: number; maxQuantityPerCall: number };
  balance: Balance;
  todaySpendCents: number;
}

export interface PurchasedKey { code: string; plan: string; durationLabel: string }

export interface CreateKeysInput {
  plan: string;
  quantity?: number;
  /** Your reference for the buyer/order (≤128 chars). Shows up in GET /keys?customerRef=. */
  customerRef?: string;
}

export interface CreateKeysResult {
  orderId: string;
  mode: RevoltMode;
  keys: PurchasedKey[];
  balance: Balance;
  /** True when Revolt answered from its idempotency store (this Idempotency-Key was already used). */
  replayed: boolean;
}

export interface KeyView {
  code: string;
  plan: string;
  durationLabel: string;
  status: 'unredeemed' | 'active' | 'expired' | 'revoked';
  purchasedAt: string;
  redeemedAt: string | null;
  expiresAt: string | null;
  platform: string | null;
  customerRef: string | null;
  orderId: string | null;
  test?: boolean;
}

export interface OrderView {
  orderId: string;
  mode: RevoltMode;
  channel: 'api' | 'dashboard' | 'pay';
  kind: 'keys' | 'extension';
  plan: string;
  quantity: number;
  status: 'processing' | 'delivered' | 'failed' | 'refunded';
  failureCode: string | null;
  retailCents: number;
  customerRef: string | null;
  createdAt: string;
  updatedAt: string;
  keys: KeyView[];
}

/** Error codes documented by the Partner API, plus client-side ones (NETWORK_ERROR, TIMEOUT, BAD_RESPONSE, CONFIG). */
export type RevoltErrorCode =
  | 'UNAUTHORIZED' | 'WRONG_ENDPOINT' | 'PARTNER_SUSPENDED' | 'PARTNER_NOT_ACTIVE'
  | 'INSUFFICIENT_BALANCE' | 'DAILY_CAP_REACHED' | 'RATE_LIMITED'
  | 'INVALID_PLAN' | 'QUANTITY_LIMIT' | 'BAD_REQUEST' | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'KEY_NOT_FOUND' | 'ORDER_NOT_FOUND'
  | 'KEY_ALREADY_REDEEMED' | 'KEY_REVOKED' | 'KEY_EXTENDED' | 'VOID_WINDOW_PASSED'
  | 'IDEMPOTENCY_MISMATCH' | 'ORDER_IN_PROGRESS' | 'ORDER_PENDING' | 'INTERNAL'
  | 'NETWORK_ERROR' | 'TIMEOUT' | 'BAD_RESPONSE' | 'CONFIG'
  | (string & {});

/**
 * Transient: retrying the SAME request with the SAME Idempotency-Key is safe and may succeed.
 * ORDER_PENDING = paid, keys not ready; ORDER_IN_PROGRESS = a concurrent call with this key is running.
 */
const TRANSIENT_CODES = new Set<string>(['ORDER_PENDING', 'ORDER_IN_PROGRESS', 'RATE_LIMITED', 'INTERNAL', 'NETWORK_ERROR', 'TIMEOUT']);

/**
 * Revolt stores a FAILED order under the Idempotency-Key for these codes and replays the same failure for
 * every later call with that key. Nothing was bought, so once the cause is fixed (top-up, next day) the
 * purchase must be retried with a NEW key. See lib/fulfill.ts.
 */
export const STORED_FAILURE_CODES = new Set<string>(['INSUFFICIENT_BALANCE', 'DAILY_CAP_REACHED']);

export class RevoltApiError extends Error {
  readonly status: number;
  readonly code: RevoltErrorCode;
  readonly details?: Record<string, unknown>;
  /** From the Retry-After header, when present. */
  readonly retryAfterMs?: number;

  constructor(init: { status: number; code: RevoltErrorCode; message: string; details?: Record<string, unknown>; retryAfterMs?: number }) {
    super(init.message);
    this.name = 'RevoltApiError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.retryAfterMs = init.retryAfterMs;
  }

  /** Safe to retry with the same Idempotency-Key. */
  get transient(): boolean {
    if (TRANSIENT_CODES.has(this.code)) return true;
    // Gateway errors (502/503/504 from a proxy, no JSON body) are transient too.
    return this.status >= 500 && this.code.startsWith('HTTP_');
  }
}

export function isRevoltApiError(error: unknown): error is RevoltApiError {
  return error instanceof RevoltApiError;
}
