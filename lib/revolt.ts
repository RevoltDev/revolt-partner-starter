/**
 * Revolt Partner API client. SERVER ONLY: it holds your secret rvk_ key.
 *
 * - The key is read from REVOLT_API_KEY and kept in a closure; it is never logged, never put in an
 *   error message and never sent anywhere but the Authorization header.
 * - Every POST takes an Idempotency-Key. Transient failures (ORDER_PENDING, ORDER_IN_PROGRESS,
 *   RATE_LIMITED, 5xx, network errors, timeouts) are retried with the SAME key and exponential
 *   backoff, within a time budget. Reusing the key is what makes retries safe: Revolt never charges twice.
 * - Everything else throws a RevoltApiError with the API's error code.
 */
import 'server-only';
import {
  RevoltApiError,
  type Catalog, type CreateKeysInput, type CreateKeysResult, type KeyView, type OrderView, type PartnerMe, type RevoltMode,
} from './revolt-types';

export * from './revolt-types';

export const DEFAULT_REVOLT_API_BASE = 'https://api.revolt.ly/v1/partner';
const API_KEY_RE = /^rvk_(live|test)_[\x21-\x7e]+$/;
const IDEMPOTENCY_KEY_RE = /^[\x21-\x7e]{8,128}$/;

export interface RevoltClientOptions {
  apiKey: string;
  baseUrl?: string;
  /** Per-request timeout. Default 8s. */
  timeoutMs?: number;
  /** Total time spent retrying one call before giving up with the last error. Default 12s. */
  retryBudgetMs?: number;
  /** Max attempts per call (first try included). Default 5. */
  maxAttempts?: number;
  /** Injection points for tests. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  logger?: Pick<Console, 'warn'>;
}

export interface RevoltClient {
  readonly mode: RevoltMode;
  me(): Promise<PartnerMe>;
  catalog(): Promise<Catalog>;
  /** POST /keys. `idempotencyKey` must be derived from your payment id (8-128 printable chars). */
  createKeys(input: CreateKeysInput, opts: { idempotencyKey: string }): Promise<CreateKeysResult>;
  getKey(code: string): Promise<KeyView>;
  listKeys(query?: { status?: KeyView['status']; customerRef?: string; orderId?: string; cursor?: string; limit?: number }): Promise<{ keys: KeyView[]; nextCursor: string | null }>;
  getOrder(orderId: string): Promise<OrderView>;
  extendKey(code: string, extensionPlan: string, opts: { idempotencyKey: string }): Promise<{ orderId: string; mode: RevoltMode; code: string; durationLabel: string; expiresAt: string; balance: CreateKeysResult['balance'] }>;
  voidKey(code: string, opts: { idempotencyKey: string }): Promise<{ code: string; status: string; voided: boolean; balance: CreateKeysResult['balance'] }>;
}

const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

export function createRevoltClient(options: RevoltClientOptions): RevoltClient {
  const apiKey = options.apiKey?.trim() ?? '';
  if (!API_KEY_RE.test(apiKey)) {
    // Deliberately does not echo the value.
    throw new RevoltApiError({ status: 0, code: 'CONFIG', message: 'REVOLT_API_KEY is missing or malformed (expected rvk_test_… or rvk_live_…).' });
  }
  const mode: RevoltMode = apiKey.startsWith('rvk_live_') ? 'live' : 'test';
  const baseUrl = (options.baseUrl || DEFAULT_REVOLT_API_BASE).replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? 8_000;
  const retryBudgetMs = options.retryBudgetMs ?? 12_000;
  const maxAttempts = options.maxAttempts ?? 5;
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const logger = options.logger ?? console;

  async function once(method: 'GET' | 'POST', path: string, body: unknown, idempotencyKey?: string): Promise<{ data: unknown; replayed: boolean }> {
    const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        cache: 'no-store',
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new RevoltApiError({
        status: 0,
        code: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: timedOut ? `Revolt API did not answer within ${timeoutMs}ms` : 'Could not reach the Revolt API',
      });
    }

    const text = await response.text();
    let json: unknown = undefined;
    try { json = text ? JSON.parse(text) : undefined; } catch { /* non-JSON (proxy error page) */ }

    if (response.ok) {
      if (json === undefined) throw new RevoltApiError({ status: response.status, code: 'BAD_RESPONSE', message: 'Revolt API returned a non-JSON response' });
      return { data: json, replayed: response.headers.get('idempotent-replayed') === 'true' };
    }

    const err = (json as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | undefined)?.error;
    throw new RevoltApiError({
      status: response.status,
      code: err?.code ?? `HTTP_${response.status}`,
      message: err?.message ?? `Revolt API returned HTTP ${response.status}`,
      details: err?.details,
      retryAfterMs: parseRetryAfter(response.headers.get('retry-after')),
    });
  }

  async function request<T>(method: 'GET' | 'POST', path: string, init: { body?: unknown; idempotencyKey?: string } = {}): Promise<{ data: T; replayed: boolean }> {
    if (method === 'POST' && (!init.idempotencyKey || !IDEMPOTENCY_KEY_RE.test(init.idempotencyKey))) {
      throw new RevoltApiError({ status: 0, code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'Every POST needs an Idempotency-Key of 8-128 printable characters, derived from your payment id.' });
    }
    const started = Date.now();
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await once(method, path, init.body, init.idempotencyKey);
        return { data: result.data as T, replayed: result.replayed };
      } catch (error) {
        if (!(error instanceof RevoltApiError) || !error.transient || attempt >= maxAttempts) throw error;
        const backoff = Math.min(4_000, 400 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 250);
        const wait = Math.max(backoff, error.retryAfterMs ?? 0);
        if (Date.now() - started + wait > retryBudgetMs) throw error;
        // Path and code only: never the key, never the body.
        logger.warn(`[revolt] ${method} ${path} → ${error.code}; retrying in ${wait}ms (attempt ${attempt + 1}/${maxAttempts}, same Idempotency-Key)`);
        await sleep(wait);
      }
    }
  }

  const enc = encodeURIComponent;

  return {
    mode,
    me: async () => (await request<PartnerMe>('GET', '/me')).data,
    catalog: async () => (await request<Catalog>('GET', '/catalog')).data,
    createKeys: async (input, { idempotencyKey }) => {
      const body = { plan: input.plan, quantity: input.quantity ?? 1, ...(input.customerRef ? { customerRef: input.customerRef } : {}) };
      const { data, replayed } = await request<Omit<CreateKeysResult, 'replayed'>>('POST', '/keys', { body, idempotencyKey });
      if (!data || !Array.isArray(data.keys) || data.keys.length === 0) {
        throw new RevoltApiError({ status: 200, code: 'BAD_RESPONSE', message: 'Revolt API returned no keys' });
      }
      return { ...data, replayed };
    },
    getKey: async code => (await request<KeyView>('GET', `/keys/${enc(code)}`)).data,
    listKeys: async (query = {}) => {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
      const qs = params.toString();
      return (await request<{ keys: KeyView[]; nextCursor: string | null }>('GET', `/keys${qs ? `?${qs}` : ''}`)).data;
    },
    getOrder: async orderId => (await request<OrderView>('GET', `/orders/${enc(orderId)}`)).data,
    extendKey: async (code, plan, { idempotencyKey }) =>
      (await request<Awaited<ReturnType<RevoltClient['extendKey']>>>('POST', `/keys/${enc(code)}/extend`, { body: { plan }, idempotencyKey })).data,
    voidKey: async (code, { idempotencyKey }) =>
      (await request<Awaited<ReturnType<RevoltClient['voidKey']>>>('POST', `/keys/${enc(code)}/void`, { body: {}, idempotencyKey })).data,
  };
}

let singleton: RevoltClient | undefined;

/** The app-wide client, configured from REVOLT_API_KEY / REVOLT_API_BASE. */
export function revolt(): RevoltClient {
  singleton ??= createRevoltClient({ apiKey: process.env.REVOLT_API_KEY ?? '', baseUrl: process.env.REVOLT_API_BASE });
  return singleton;
}

/** 'live' | 'test' from REVOLT_API_KEY without building a client (null when unset/malformed). */
export function revoltModeFromEnv(): RevoltMode | null {
  const key = process.env.REVOLT_API_KEY?.trim() ?? '';
  if (!API_KEY_RE.test(key)) return null;
  return key.startsWith('rvk_live_') ? 'live' : 'test';
}
