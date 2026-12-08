/**
 * Revolt Pay mode: checkout links, the public partner JSON and the live-price merge.
 * Run: npm test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brandSchema } from '../lib/brand-schema';
import {
  checkoutUrl, extendUrl, fetchPublicPartner, loaderUrlFor, mergeLivePlans, parsePublicPartner, publicPartnerUrl, PAY_SCRIPT_URL,
} from '../lib/revolt-pay';

const plans = [
  { plan: '1week', name: '1 Week', priceCents: 1200, description: 'Try it.' },
  { plan: '1month', name: '1 Month', priceCents: 2900, highlight: true },
];

const live = (over: Record<string, unknown> = {}) => ({
  slug: 'nova', name: 'Nova Keys', logoUrl: null, loaderUrl: 'https://api.revolt.ly/p/nova/loader.user.js',
  pay: {
    enabled: true,
    keys: [
      { plan: '1month', label: '1 Month Key', durationMs: 2_592_000_000, priceCents: 3100, checkoutUrl: 'https://evil.example/1month' },
      { plan: '1day', label: '1 Day Key', durationMs: 86_400_000, priceCents: 400, checkoutUrl: 'https://pay.revolt.ly/nova/1day' },
    ],
    extensions: [],
  },
  listed: false,
  ...over,
});

test('URLs point at pay.revolt.ly and api.revolt.ly', () => {
  assert.equal(checkoutUrl('nova', '1week'), 'https://pay.revolt.ly/nova/1week');
  assert.equal(checkoutUrl('nova', '1week', { email: 'a+b@x.com', ref: 'order 42' }), 'https://pay.revolt.ly/nova/1week?email=a%2Bb%40x.com&ref=order+42');
  assert.equal(extendUrl('nova', 'NOVA_AB12-CD34-EF56-GH78', '24hours'), 'https://pay.revolt.ly/nova/extend?key=NOVA_AB12-CD34-EF56-GH78&plan=24hours');
  assert.equal(loaderUrlFor('nova'), 'https://api.revolt.ly/p/nova/loader.user.js');
  assert.equal(publicPartnerUrl('nova'), 'https://api.revolt.ly/partners/public/nova');
  assert.equal(PAY_SCRIPT_URL, 'https://pay.revolt.ly/pay.js');
});

test('no live data: config plans and prices', () => {
  const r = mergeLivePlans('nova', plans, null);
  assert.equal(r.status, 'fallback');
  assert.deepEqual(r.plans.map(p => [p.plan, p.priceCents, p.checkoutUrl]), [['1week', 1200, 'https://pay.revolt.ly/nova/1week'], ['1month', 2900, 'https://pay.revolt.ly/nova/1month']]);
});

test('live data: only priced plans, live prices, config names first, links built from the slug', () => {
  const r = mergeLivePlans('nova', plans, parsePublicPartner(live()));
  assert.equal(r.status, 'live');
  assert.deepEqual(r.plans.map(p => [p.plan, p.name, p.priceCents]), [['1month', '1 Month', 3100], ['1day', '1 Day Key', 400]]);
  assert.equal(r.plans[0].highlight, true);
  assert.equal(r.plans[0].checkoutUrl, 'https://pay.revolt.ly/nova/1month'); // never the URL from the response
});

test('Revolt Pay off, suspended, or a different slug', () => {
  assert.equal(mergeLivePlans('nova', plans, parsePublicPartner(live({ pay: { enabled: false, keys: [], extensions: [] } }))).status, 'paused');
  assert.equal(mergeLivePlans('nova', plans, parsePublicPartner({ slug: 'nova', name: 'Nova Keys', suspended: true })).status, 'suspended');
  assert.equal(mergeLivePlans('nova', plans, parsePublicPartner(live({ slug: 'other' }))).status, 'fallback');
});

test('parsePublicPartner rejects junk and drops malformed plans', () => {
  assert.equal(parsePublicPartner(null), null);
  assert.equal(parsePublicPartner({ error: { code: 'PARTNER_NOT_FOUND' } }), null);
  assert.equal(parsePublicPartner({ slug: 'nova', name: 'x', pay: { enabled: true } }), null);
  const p = parsePublicPartner(live({ pay: { enabled: true, keys: [{ plan: '../x', label: 'bad', priceCents: 100 }, { plan: '1week', label: 'ok', priceCents: -5 }, { plan: '1week', label: 'ok', priceCents: 1300 }] } }));
  assert.ok(p && !p.suspended);
  assert.deepEqual(p.pay.keys.map(k => k.priceCents), [1300]);
});

test('fetchPublicPartner never throws', async () => {
  const failing = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  assert.equal(await fetchPublicPartner('nova', { fetchImpl: failing }), null);
  const notFound = (async () => new Response('{"error":{"code":"PARTNER_NOT_FOUND"}}', { status: 404 })) as unknown as typeof fetch;
  assert.equal(await fetchPublicPartner('nova', { fetchImpl: notFound }), null);
  let asked = '';
  const ok = (async (url: string) => { asked = url; return new Response(JSON.stringify(live())); }) as unknown as typeof fetch;
  const r = await fetchPublicPartner('nova', { fetchImpl: ok });
  assert.equal(asked, 'https://api.revolt.ly/partners/public/nova');
  assert.ok(r && !r.suspended && r.pay.keys.length === 2);
});

test('brand.config mode is required and limited to revolt-pay / own-stripe', () => {
  const base = {
    name: 'Nova Keys', tagline: '', slug: 'nova',
    colors: { accent: '#000000', accentText: '#ffffff', background: '#000000', surface: '#000000', border: '#000000', text: '#ffffff', muted: '#888888' },
    links: { supportUrl: 'https://example.com/help', supportEmail: null, discordUrl: null, websiteUrl: null },
    install: { loaderUrl: null },
    legal: { sellerName: 'x', country: 'x', refundWindowDays: 7 },
    currency: 'usd', plans,
  };
  assert.equal(brandSchema.safeParse({ ...base, mode: 'revolt-pay' }).success, true);
  assert.equal(brandSchema.safeParse({ ...base, mode: 'own-stripe' }).success, true);
  assert.equal(brandSchema.safeParse({ ...base, mode: 'own' }).success, false);
  assert.equal(brandSchema.safeParse(base).success, false);
  const parsed = brandSchema.parse({ ...base, mode: 'revolt-pay' });
  assert.deepEqual(parsed.revoltPay, { embed: true, livePrices: true });
  assert.equal(parsed.install.instructionsUrl, null);
  assert.equal(parsed.install.selfHosted, true);
  assert.equal(brandSchema.safeParse({ ...base, mode: 'revolt-pay', name: 'Revolt Keys' }).success, false);
});
