import { NextResponse } from 'next/server';
import { brand, findPlan } from '@/lib/brand';
import { revoltModeFromEnv } from '@/lib/revolt';
import { CHECKOUT_SOURCE, siteUrl, stripe, stripeIsLive } from '@/lib/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/checkout (form field or JSON `plan`) → 303 redirect to Stripe Checkout on YOUR Stripe account.
 * The price comes from brand.config.ts on the server; the browser only chooses the plan id.
 * No key is bought here. That happens in the Stripe webhook once the payment is confirmed.
 */
export async function POST(req: Request) {
  // Revolt Pay mode: buyers pay on Revolt's checkout, so this storefront has no checkout of its own.
  if (brand.mode !== 'own-stripe') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const planId = await readPlan(req);
  const plan = planId ? findPlan(planId) : undefined;
  if (!plan) return NextResponse.json({ error: 'Unknown plan' }, { status: 400 });

  // Refuse mixed modes: live Stripe + test Revolt key would sell TEST keys that never work;
  // test Stripe + live Revolt key would spend real balance on fake payments.
  const revoltMode = revoltModeFromEnv();
  if (!revoltMode) return NextResponse.json({ error: 'Store is not configured (REVOLT_API_KEY).' }, { status: 503 });
  if ((revoltMode === 'live') !== stripeIsLive()) {
    console.error('[checkout] refusing: STRIPE_SECRET_KEY and REVOLT_API_KEY are in different modes (live vs test).');
    return NextResponse.json({ error: 'Store is not configured correctly. Please try again later.' }, { status: 503 });
  }

  const base = siteUrl();
  const session = await stripe().checkout.sessions.create({
    mode: 'payment',
    line_items: [{
      quantity: 1,
      price_data: {
        currency: brand.currency,
        unit_amount: plan.priceCents,
        product_data: { name: `${brand.name} · ${plan.name}`, ...(plan.description ? { description: plan.description } : {}) },
      },
    }],
    // The webhook reads these. `source` lets it ignore other checkouts on your Stripe account.
    metadata: { source: CHECKOUT_SOURCE, revolt_plan: plan.plan, revolt_quantity: '1' },
    payment_intent_data: { metadata: { source: CHECKOUT_SOURCE, revolt_plan: plan.plan } },
    success_url: `${base}/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/?cancelled=1`,
  });

  if (!session.url) return NextResponse.json({ error: 'Could not start checkout' }, { status: 502 });
  return NextResponse.redirect(session.url, { status: 303 });
}

async function readPlan(req: Request): Promise<string | null> {
  const type = req.headers.get('content-type') ?? '';
  try {
    if (type.includes('application/json')) {
      const body = (await req.json()) as { plan?: unknown };
      return typeof body.plan === 'string' ? body.plan : null;
    }
    const form = await req.formData();
    const value = form.get('plan');
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}
