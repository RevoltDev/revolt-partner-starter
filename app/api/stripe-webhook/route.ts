import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { brand } from '@/lib/brand';
import { fulfillPaidCheckout } from '@/lib/fulfill';
import { hooks } from '@/lib/hooks';
import { revolt } from '@/lib/revolt';
import { orderStore } from '@/lib/store';
import { CHECKOUT_SOURCE, stripe } from '@/lib/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Stripe → this endpoint. The ONLY place keys are bought.
 *
 * 1. Verify the signature against the raw body (STRIPE_WEBHOOK_SECRET). Unsigned or tampered → 400.
 * 2. On a paid checkout.session.completed / async_payment_succeeded from this storefront, buy the keys with
 *    Idempotency-Key = the Checkout Session id (lib/fulfill.ts explains why that never double-buys).
 * 3. 200 when the keys are stored; 500 otherwise so Stripe redelivers (it retries for up to 3 days).
 */
export async function POST(req: Request) {
  if (brand.mode !== 'own-stripe') {
    // Revolt Pay mode buys nothing here. If Stripe still calls this, remove the webhook endpoint in Stripe
    // (or switch back to own-stripe: Stripe keeps retrying for 3 days, so nothing paid is lost meanwhile).
    console.error('[stripe-webhook] ignored: brand.config.ts mode is not "own-stripe"');
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const signature = req.headers.get('stripe-signature');
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[stripe-webhook] STRIPE_WEBHOOK_SECRET is not set');
    return NextResponse.json({ error: 'not configured' }, { status: 500 });
  }
  if (!signature) return NextResponse.json({ error: 'missing signature' }, { status: 400 });

  const rawBody = await req.text(); // must be the exact bytes Stripe signed: never JSON.parse before verifying
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    return NextResponse.json({ error: 'invalid signature' }, { status: 400 });
  }

  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') {
    return NextResponse.json({ received: true, ignored: event.type });
  }

  const session = event.data.object;
  if (session.metadata?.source !== CHECKOUT_SOURCE || !session.metadata.revolt_plan) {
    return NextResponse.json({ received: true, ignored: 'not a storefront checkout' });
  }
  if (session.payment_status !== 'paid') {
    // Delayed methods: checkout.session.async_payment_succeeded will follow once the money arrives.
    return NextResponse.json({ received: true, ignored: `payment_status=${session.payment_status}` });
  }

  const quantity = Number.parseInt(session.metadata.revolt_quantity ?? '1', 10);
  const outcome = await fulfillPaidCheckout(
    { revolt: revolt(), store: orderStore(), hooks },
    {
      sessionId: session.id,
      plan: session.metadata.revolt_plan,
      quantity: Number.isInteger(quantity) && quantity > 0 ? quantity : 1,
      livemode: session.livemode,
      customerEmail: session.customer_details?.email ?? null,
      amountTotal: session.amount_total,
      currency: session.currency,
    },
  );

  if (outcome.ok) return NextResponse.json({ received: true, delivered: true });
  // Not delivered yet: make Stripe retry later. The code is safe to show in the Stripe dashboard.
  return NextResponse.json({ received: true, delivered: false, code: outcome.error.code }, { status: 500 });
}
