/**
 * lib/revolt.ts against a mocked fetch: retries keep the Idempotency-Key, error codes map, the key is never logged.
 * Runs with --conditions=react-server so `import 'server-only'` resolves to its no-op build.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRevoltClient, RevoltApiError } from '../lib/revolt';

const API_KEY = 'rvk_test_SECRETsecretSECRET123';

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | 'network-error';

function mockFetch(replies: Reply[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const reply = replies.shift();
    if (!reply) throw new Error('no more mocked replies');
    if (reply === 'network-error') throw new TypeError('fetch failed');
    return new Response(reply.body === undefined ? '' : JSON.stringify(reply.body), { status: reply.status, headers: reply.headers });
  }) as typeof fetch;
  return { fn, calls };
}

function client(replies: Reply[], logs: string[] = []) {
  const { fn, calls } = mockFetch(replies);
  const revolt = createRevoltClient({
    apiKey: API_KEY,
    fetch: fn,
    sleep: async () => {},
    logger: { warn: (...args: unknown[]) => { logs.push(args.join(' ')); } },
  });
  return { revolt, calls };
}

const header = (init: RequestInit, name: string) => (init.headers as Record<string, string>)[name];
const ok = { status: 201, body: { orderId: 'o1', mode: 'test', keys: [{ code: 'TEST_AAAA-BBBB-CCCC-DDDD', plan: '1week', durationLabel: '1 week' }], balance: {} } };
const err = (status: number, code: string, headers?: Record<string, string>): Reply => ({ status, body: { error: { code, message: code } }, headers });

test('ORDER_PENDING, ORDER_IN_PROGRESS and network errors are retried with the same Idempotency-Key', async () => {
  const logs: string[] = [];
  const { revolt, calls } = client([err(503, 'ORDER_PENDING'), err(409, 'ORDER_IN_PROGRESS'), 'network-error', ok], logs);
  const result = await revolt.createKeys({ plan: '1week', customerRef: 'cs_test_1' }, { idempotencyKey: 'cs_test_abcdefgh' });
  assert.equal(result.keys[0].code, 'TEST_AAAA-BBBB-CCCC-DDDD');
  assert.equal(calls.length, 4);
  assert.ok(calls.every(c => header(c.init, 'Idempotency-Key') === 'cs_test_abcdefgh'));
  assert.ok(calls.every(c => c.init.body === calls[0].init.body), 'identical body on every retry');
  assert.equal(header(calls[0].init, 'Authorization'), `Bearer ${API_KEY}`);
  assert.equal(calls[0].url, 'https://api.revolt.ly/v1/partner/keys');
  assert.ok(logs.length === 3 && logs.every(l => !l.includes(API_KEY) && !l.includes('SECRET')), 'logs never contain the key');
});

test('reports Idempotent-Replayed', async () => {
  const { revolt } = client([{ ...ok, headers: { 'Idempotent-Replayed': 'true' } }]);
  const result = await revolt.createKeys({ plan: '1week' }, { idempotencyKey: 'cs_test_abcdefgh' });
  assert.equal(result.replayed, true);
});

test('INSUFFICIENT_BALANCE and DAILY_CAP_REACHED are not retried and keep their code and details', async () => {
  for (const [status, code] of [[402, 'INSUFFICIENT_BALANCE'], [429, 'DAILY_CAP_REACHED']] as const) {
    const { revolt, calls } = client([{ status, body: { error: { code, message: 'x', details: { neededCents: 1000 } } } }]);
    await assert.rejects(
      revolt.createKeys({ plan: '1week' }, { idempotencyKey: 'cs_test_abcdefgh' }),
      (e: unknown) => e instanceof RevoltApiError && e.code === code && e.status === status && !e.transient && e.details?.neededCents === 1000,
    );
    assert.equal(calls.length, 1);
  }
});

test('RATE_LIMITED with a Retry-After beyond the retry budget gives up instead of stalling the webhook', async () => {
  const { revolt, calls } = client([err(429, 'RATE_LIMITED', { 'Retry-After': '60' }), ok]);
  await assert.rejects(revolt.createKeys({ plan: '1week' }, { idempotencyKey: 'cs_test_abcdefgh' }), (e: unknown) => e instanceof RevoltApiError && e.code === 'RATE_LIMITED' && e.retryAfterMs === 60_000);
  assert.equal(calls.length, 1);
});

test('RATE_LIMITED with a short Retry-After is retried', async () => {
  const { revolt, calls } = client([err(429, 'RATE_LIMITED', { 'Retry-After': '1' }), ok]);
  await revolt.createKeys({ plan: '1week' }, { idempotencyKey: 'cs_test_abcdefgh' });
  assert.equal(calls.length, 2);
});

test('gateway errors without a JSON body are transient', async () => {
  const { revolt, calls } = client([{ status: 502 }, ok]);
  await revolt.createKeys({ plan: '1week' }, { idempotencyKey: 'cs_test_abcdefgh' });
  assert.equal(calls.length, 2);
});

test('POST without a valid Idempotency-Key is refused locally', async () => {
  const { revolt, calls } = client([ok]);
  await assert.rejects(revolt.createKeys({ plan: '1week' }, { idempotencyKey: 'short' }), (e: unknown) => e instanceof RevoltApiError && e.code === 'IDEMPOTENCY_KEY_REQUIRED');
  assert.equal(calls.length, 0);
});

test('a malformed API key fails without echoing it', () => {
  assert.throws(() => createRevoltClient({ apiKey: 'sk_live_oops_this_is_stripe' }), (e: unknown) => e instanceof RevoltApiError && e.code === 'CONFIG' && !e.message.includes('oops'));
});

test('mode follows the key prefix', () => {
  assert.equal(createRevoltClient({ apiKey: 'rvk_live_x123' }).mode, 'live');
  assert.equal(createRevoltClient({ apiKey: 'rvk_test_x123' }).mode, 'test');
});
