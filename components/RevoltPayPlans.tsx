'use client';

import { useEffect, useState } from 'react';
import { fetchPublicPartner, mergeLivePlans, type ConfigPlan, type PlansStatus, type ShopPlan } from '@/lib/revolt-pay';

/** Minimal shape of the embed script's global (https://pay.revolt.ly/pay.js). */
type RevoltPayGlobal = { open(opts: { partner: string; plan: string; email?: string; ref?: string }): void };

/**
 * Revolt Pay plan cards. Server-rendered with the brand.config.ts prices (so it works without JavaScript),
 * then refreshed with your live prices. Each Buy button is a real link to Revolt's checkout page; with the
 * embed on and pay.js loaded, the click opens the checkout in an overlay instead. No secrets here: the
 * key is shown inside Revolt's checkout and emailed to the buyer, never sent to this page.
 */
export function RevoltPayPlans({ slug, plans, embed, livePrices, currency, supportUrl }: {
  slug: string; plans: ConfigPlan[]; embed: boolean; livePrices: boolean; currency: string; supportUrl: string;
}) {
  const [state, setState] = useState<{ status: PlansStatus; plans: ShopPlan[] }>(() => mergeLivePlans(slug, plans, null));
  const [paid, setPaid] = useState(false);

  useEffect(() => {
    if (!livePrices) return;
    let cancelled = false;
    void fetchPublicPartner(slug).then(live => { if (!cancelled && live) setState(mergeLivePlans(slug, plans, live)); });
    return () => { cancelled = true; };
  }, [slug, plans, livePrices]);

  useEffect(() => {
    const onSuccess = () => setPaid(true);
    window.addEventListener('revoltpay:success', onSuccess);
    return () => window.removeEventListener('revoltpay:success', onSuccess);
  }, []);

  const price = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);

  if (state.status === 'suspended' || state.status === 'paused') {
    return (
      <p className="notice">
        Sales are paused right now. <a href={supportUrl} target="_blank" rel="noopener noreferrer">Contact support</a> for help.
      </p>
    );
  }

  return (
    <>
      {paid && <p className="notice">Thanks for your purchase! Your key is shown in the checkout window and on its way to your email.</p>}
      <section className="plans">
        {state.plans.map(plan => (
          <div key={plan.plan} className={`plan${plan.highlight ? ' highlight' : ''}`}>
            {plan.highlight && <span className="badge">Popular</span>}
            <div className="plan-name">{plan.name}</div>
            <div className="plan-price">{price(plan.priceCents)}</div>
            {plan.description && <p className="plan-desc">{plan.description}</p>}
            <a
              className="button"
              href={plan.checkoutUrl}
              rel="noopener"
              onClick={e => {
                const revoltPay = (window as unknown as { RevoltPay?: RevoltPayGlobal }).RevoltPay;
                if (!embed || !revoltPay?.open) return; // plain link: Revolt's checkout page
                e.preventDefault();
                revoltPay.open({ partner: slug, plan: plan.plan });
              }}
            >
              Buy {plan.name}
            </a>
          </div>
        ))}
      </section>
    </>
  );
}
