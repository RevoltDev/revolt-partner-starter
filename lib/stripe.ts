import 'server-only';
import Stripe from 'stripe';

let client: Stripe | undefined;

/** Your own Stripe account, from STRIPE_SECRET_KEY. Server only. */
export function stripe(): Stripe {
  if (!client) {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    if (!key || !/^(sk|rk)_(test|live)_/.test(key)) throw new Error('STRIPE_SECRET_KEY is missing or malformed (expected sk_test_… or sk_live_…).');
    client = new Stripe(key, { appInfo: { name: 'revolt-partner-starter' } });
  }
  return client;
}

export function stripeIsLive(): boolean {
  return /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY?.trim() ?? '');
}

export function siteUrl(): string {
  const url = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');
  if (!url) throw new Error('NEXT_PUBLIC_SITE_URL is not set (e.g. http://localhost:3000 or https://yourshop.com).');
  return url;
}

/** Marks Checkout Sessions created by this storefront, so the webhook ignores your other Stripe products. */
export const CHECKOUT_SOURCE = 'revolt-partner-starter';

export const SESSION_ID_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
