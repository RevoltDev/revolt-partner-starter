import 'server-only';
import Stripe from 'stripe';
import { findPlan } from './brand';
import { orderStore } from './store';
import { CHECKOUT_SOURCE, SESSION_ID_RE, stripe } from './stripe';

/** What the buyer's success page may know. Never includes internal error codes or balances. */
export type BuyerOrderStatus =
  | { status: 'delivered'; planName: string; keys: { code: string; durationLabel: string }[]; test: boolean }
  | { status: 'processing' } // paid; the webhook has not finished buying the key yet
  | { status: 'delayed' } // paid; fulfillment hit a problem the seller must fix (they were alerted)
  | { status: 'awaiting_payment' } // delayed payment method, not settled yet
  | { status: 'not_found' };

/**
 * Reads the stored result for a Checkout Session. READ ONLY: this never buys a key. Keys are bought only by
 * the verified Stripe webhook, so a forged or replayed success URL can never mint anything.
 */
export async function getBuyerOrderStatus(sessionId: string): Promise<BuyerOrderStatus> {
  if (!SESSION_ID_RE.test(sessionId)) return { status: 'not_found' };

  const record = await orderStore().get(sessionId);
  if (record?.status === 'delivered' && record.keys?.length) {
    return {
      status: 'delivered',
      planName: findPlan(record.plan)?.name ?? record.plan,
      keys: record.keys.map(k => ({ code: k.code, durationLabel: k.durationLabel })),
      test: record.revoltMode === 'test',
    };
  }
  if (record?.status === 'failed') return { status: 'delayed' };
  if (record) return { status: 'processing' };

  // No record yet: the webhook may simply not have arrived. Ask Stripe whether this is a real, paid session.
  try {
    const session = await stripe().checkout.sessions.retrieve(sessionId);
    if (session.metadata?.source !== CHECKOUT_SOURCE) return { status: 'not_found' };
    if (session.payment_status === 'paid') return { status: 'processing' };
    if (session.status === 'complete') return { status: 'awaiting_payment' };
    return { status: 'not_found' };
  } catch (error) {
    if (error instanceof Stripe.errors.StripeInvalidRequestError) return { status: 'not_found' };
    throw error;
  }
}
