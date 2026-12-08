/**
 * Webhook fulfillment idempotency, with a mocked Revolt API that behaves like the real one:
 * same Idempotency-Key + same body → the stored result is replayed; a stored failure is replayed too.
 * Run: npm test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fulfillPaidCheckout, idempotencyKeyFor, type FulfillDeps, type PaidCheckout } from '../lib/fulfill';
import { RevoltApiError, type CreateKeysInput, type CreateKeysResult, type RevoltMode } from '../lib/revolt-types';
import { MemoryOrderStore } from '../lib/store/memory';

const quiet = { error() {}, warn() {} };
const balance = { prepaidCents: 0, prepaidHeldCents: 0, earningsPendingCents: 0, earningsAvailableCents: 0 };

/** Minimal model of POST /v1/partner/keys idempotency. */
class FakeRevolt {
  mode: RevoltMode = 'test';
  calls: { key: string; body: string }[] = [];
  keysMinted = 0;
  prepaidCents = 10_000;
  /** Errors to throw before touching the idempotency store (transient conditions). */
  transientQueue: RevoltApiError[] = [];
  private stored = new Map<string, { body: string; result?: Omit<CreateKeysResult, 'replayed'>; error?: RevoltApiError }>();

  createKeys = async (input: CreateKeysInput, opts: { idempotencyKey: string }): Promise<CreateKeysResult> => {
    const body = JSON.stringify({ plan: input.plan, quantity: input.quantity ?? 1, customerRef: input.customerRef });
    this.calls.push({ key: opts.idempotencyKey, body });
    await new Promise(r => setTimeout(r, 5)); // let concurrent calls interleave
    const transient = this.transientQueue.shift();
    if (transient) throw transient;

    const prior = this.stored.get(opts.idempotencyKey);
    if (prior) {
      if (prior.body !== body) throw new RevoltApiError({ status: 409, code: 'IDEMPOTENCY_MISMATCH', message: 'mismatch' });
      if (prior.error) throw prior.error;
      return { ...prior.result!, replayed: true };
    }
    if (this.prepaidCents < 1000) {
      const error = new RevoltApiError({ status: 402, code: 'INSUFFICIENT_BALANCE', message: 'top up' });
      this.stored.set(opts.idempotencyKey, { body, error }); // Revolt stores failed orders under the key
      throw error;
    }
    this.prepaidCents -= 1000;
    const quantity = input.quantity ?? 1;
    const keys = Array.from({ length: quantity }, () => ({ code: `TEST_KEY${++this.keysMinted}`, plan: input.plan, durationLabel: '1 week' }));
    const result = { orderId: `ord_${this.keysMinted}`, mode: this.mode, keys, balance };
    this.stored.set(opts.idempotencyKey, { body, result });
    return { ...result, replayed: false };
  };
}

function setup() {
  const revolt = new FakeRevolt();
  const store = new MemoryOrderStore();
  const delivered: string[] = [];
  const failed: string[] = [];
  const deps: FulfillDeps = {
    revolt,
    store,
    logger: quiet,
    hooks: { onDelivered: r => { delivered.push(r.sessionId); }, onFailed: (r, e) => { failed.push(`${r.sessionId}:${e.code}`); } },
  };
  return { revolt, store, deps, delivered, failed };
}

const checkout = (overrides: Partial<PaidCheckout> = {}): PaidCheckout => ({
  sessionId: 'cs_test_a1B2c3D4e5F6g7H8i9J0',
  plan: '1week',
  quantity: 1,
  livemode: false,
  customerEmail: 'buyer@example.com',
  amountTotal: 1200,
  currency: 'usd',
  ...overrides,
});

test('uses the Checkout Session id as the Idempotency-Key and the session as customerRef', async () => {
  const { revolt, deps } = setup();
  const outcome = await fulfillPaidCheckout(deps, checkout());
  assert.equal(outcome.ok, true);
  assert.deepEqual(revolt.calls.map(c => c.key), ['cs_test_a1B2c3D4e5F6g7H8i9J0']);
  assert.match(revolt.calls[0].body, /"customerRef":"cs_test_a1B2c3D4e5F6g7H8i9J0"/);
});

test('a redelivered webhook does not call Revolt again and does not re-run onDelivered', async () => {
  const { revolt, deps, delivered } = setup();
  const first = await fulfillPaidCheckout(deps, checkout());
  const second = await fulfillPaidCheckout(deps, checkout());
  assert.ok(first.ok && second.ok);
  assert.equal(second.alreadyDelivered, true);
  assert.equal(revolt.calls.length, 1);
  assert.equal(revolt.keysMinted, 1);
  assert.deepEqual(delivered, [checkout().sessionId]);
});

test('concurrent deliveries (completed + async_payment_succeeded + retry) buy exactly one key', async () => {
  const { revolt, store, deps, delivered } = setup();
  const outcomes = await Promise.all([1, 2, 3, 4, 5].map(() => fulfillPaidCheckout(deps, checkout())));
  assert.ok(outcomes.every(o => o.ok));
  assert.equal(revolt.keysMinted, 1, 'only one key bought');
  assert.ok(revolt.calls.every(c => c.key === checkout().sessionId), 'all calls share one Idempotency-Key');
  assert.equal(delivered.length, 1, 'onDelivered ran once');
  const record = await store.get(checkout().sessionId);
  assert.equal(record?.status, 'delivered');
  assert.equal(record?.keys?.[0].code, 'TEST_KEY1');
});

test('the body is stable across redeliveries even if a later event carries different data', async () => {
  const { revolt, deps } = setup();
  revolt.transientQueue.push(new RevoltApiError({ status: 503, code: 'ORDER_PENDING', message: 'pending' }));
  const first = await fulfillPaidCheckout(deps, checkout());
  assert.equal(first.ok, false);
  // Same session, different (bogus) plan in the redelivery: the stored record wins, no IDEMPOTENCY_MISMATCH.
  const second = await fulfillPaidCheckout(deps, checkout({ plan: '1year', quantity: 3 }));
  assert.equal(second.ok, true);
  assert.equal(new Set(revolt.calls.map(c => c.body)).size, 1);
  assert.equal(revolt.keysMinted, 1);
});

test('transient errors keep the same key and status processing; onFailed is not called', async () => {
  const { revolt, store, deps, failed } = setup();
  revolt.transientQueue.push(new RevoltApiError({ status: 503, code: 'ORDER_PENDING', message: 'pending' }));
  const first = await fulfillPaidCheckout(deps, checkout());
  assert.equal(first.ok, false);
  assert.equal(!first.ok && first.transient, true);
  assert.equal((await store.get(checkout().sessionId))?.status, 'processing');
  assert.deepEqual(failed, []);

  const second = await fulfillPaidCheckout(deps, checkout());
  assert.equal(second.ok, true);
  assert.deepEqual(revolt.calls.map(c => c.key), [checkout().sessionId, checkout().sessionId]);
});

test('INSUFFICIENT_BALANCE: alerts, then after a top-up the next delivery uses the next key generation', async () => {
  const { revolt, store, deps, failed, delivered } = setup();
  revolt.prepaidCents = 0;

  const first = await fulfillPaidCheckout(deps, checkout());
  assert.equal(first.ok, false);
  assert.deepEqual(failed, [`${checkout().sessionId}:INSUFFICIENT_BALANCE`]);
  const afterFailure = await store.get(checkout().sessionId);
  assert.equal(afterFailure?.status, 'failed');
  assert.equal(afterFailure?.attempt, 1);

  revolt.prepaidCents = 10_000; // partner tops up; Stripe redelivers
  const second = await fulfillPaidCheckout(deps, checkout());
  assert.equal(second.ok, true);
  assert.deepEqual(revolt.calls.map(c => c.key), [idempotencyKeyFor(checkout().sessionId, 0), idempotencyKeyFor(checkout().sessionId, 1)]);
  assert.equal(revolt.calls[1].key, `${checkout().sessionId}.retry-1`);
  assert.equal(revolt.keysMinted, 1);
  assert.deepEqual(delivered, [checkout().sessionId]);
});

test('concurrent deliveries after a stored failure agree on one next key (no double buy)', async () => {
  const { revolt, store, deps } = setup();
  revolt.prepaidCents = 0;
  await Promise.all([1, 2, 3].map(() => fulfillPaidCheckout(deps, checkout())));
  assert.equal((await store.get(checkout().sessionId))?.attempt, 1, 'generation set to failed+1, not incremented per delivery');

  revolt.prepaidCents = 10_000;
  const outcomes = await Promise.all([1, 2, 3].map(() => fulfillPaidCheckout(deps, checkout())));
  assert.ok(outcomes.every(o => o.ok));
  assert.equal(revolt.keysMinted, 1);
  assert.deepEqual(new Set(revolt.calls.slice(3).map(c => c.key)), new Set([`${checkout().sessionId}.retry-1`]));
});

test('non-stored failures (e.g. PARTNER_NOT_ACTIVE) keep the same key for the retry', async () => {
  const { revolt, store, deps } = setup();
  revolt.transientQueue.push(new RevoltApiError({ status: 403, code: 'PARTNER_NOT_ACTIVE', message: 'not approved' }));
  const first = await fulfillPaidCheckout(deps, checkout());
  assert.equal(first.ok, false);
  assert.equal((await store.get(checkout().sessionId))?.attempt, 0);
  assert.equal((await store.get(checkout().sessionId))?.status, 'failed');
  await fulfillPaidCheckout(deps, checkout());
  assert.deepEqual(revolt.calls.map(c => c.key), [checkout().sessionId, checkout().sessionId]);
});

test('refuses mixed modes without calling Revolt', async () => {
  const { revolt, deps, failed } = setup();
  revolt.mode = 'test';
  const liveSale = await fulfillPaidCheckout(deps, checkout({ sessionId: 'cs_live_a1B2c3D4e5F6g7H8i9J0', livemode: true }));
  assert.equal(liveSale.ok, false);
  assert.equal(!liveSale.ok && liveSale.error.code, 'MODE_MISMATCH');
  assert.equal(revolt.calls.length, 0);
  assert.deepEqual(failed, ['cs_live_a1B2c3D4e5F6g7H8i9J0:MODE_MISMATCH']);
});

test('FileOrderStore: concurrent deliveries for several sessions persist one delivered record each', async () => {
  const { mkdtemp, readFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { FileOrderStore } = await import('../lib/store/file');
  const dir = await mkdtemp(path.join(tmpdir(), 'orders-'));
  try {
    const file = path.join(dir, 'orders.json');
    const revolt = new FakeRevolt();
    const deps: FulfillDeps = { revolt, store: new FileOrderStore(file), logger: quiet };
    const ids = ['cs_test_aaaaaaaaaaaa', 'cs_test_bbbbbbbbbbbb', 'cs_test_cccccccccccc'];
    await Promise.all(ids.flatMap(id => [1, 2].map(() => fulfillPaidCheckout(deps, checkout({ sessionId: id })))));
    assert.equal(revolt.keysMinted, 3);
    const saved = JSON.parse(await readFile(file, 'utf8')) as Record<string, { status: string }>;
    assert.deepEqual(Object.keys(saved).sort(), ids);
    assert.ok(Object.values(saved).every(r => r.status === 'delivered'));
    // A fresh store instance (= server restart) still sees them.
    assert.equal((await new FileOrderStore(file).get(ids[0]))?.status, 'delivered');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
