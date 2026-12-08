import 'server-only';
import type { FulfillHooks } from './fulfill';

/**
 * Your hooks into fulfillment. Both run on the server inside the Stripe webhook.
 *
 * onDelivered: email the key to the buyer. The success page already shows it, but an email means buyers
 * who close the tab still get their key. Plug in any provider (Resend, Postmark, SES, SMTP...):
 *
 *   await sendEmail({
 *     to: record.customerEmail,
 *     subject: `Your ${brand.name} key`,
 *     text: `Your key: ${record.keys!.map(k => k.code).join(', ')}\nInstall: ${process.env.NEXT_PUBLIC_SITE_URL}/install`,
 *   });
 *
 * It runs at most once per order in normal operation; after a crash at the wrong moment it can run again,
 * so don't treat it as a ledger.
 *
 * onFailed: alert yourself. INSUFFICIENT_BALANCE means top up at revolt.ly/dashboard/partner; Stripe keeps
 * retrying the webhook for up to 3 days, and the next retry after your top-up delivers the key.
 *
 * Never log key codes or the full record here; logs end up in third-party dashboards.
 */
export const hooks: FulfillHooks = {
  async onDelivered(record) {
    console.info(`[order] delivered ${record.keys?.length ?? 0} key(s) for session ${record.sessionId} (Revolt order ${record.revoltOrderId})`);
    // TODO: send the key to record.customerEmail.
  },
  async onFailed(record, error) {
    console.error(`[order] ACTION NEEDED: session ${record.sessionId} is paid but has no key yet: ${error.code}: ${error.message}`);
    // TODO: notify yourself (Discord webhook, email, pager...).
  },
};
