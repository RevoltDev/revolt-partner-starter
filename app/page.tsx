import Link from 'next/link';
import { brand, formatPrice } from '@/lib/brand';

export default async function StorefrontPage({ searchParams }: { searchParams: Promise<{ cancelled?: string }> }) {
  const { cancelled } = await searchParams;

  return (
    <>
      <section className="center">
        <h1>{brand.name}</h1>
        <p className="lead">{brand.tagline}</p>
      </section>

      {cancelled && <p className="notice">Checkout cancelled. You were not charged.</p>}

      <section className="plans">
        {brand.plans.map(plan => (
          <div key={plan.plan} className={`plan${plan.highlight ? ' highlight' : ''}`}>
            {plan.highlight && <span className="badge">Popular</span>}
            <div className="plan-name">{plan.name}</div>
            <div className="plan-price">{formatPrice(plan.priceCents)}</div>
            <p className="plan-desc">{plan.description}</p>
            {/*
              Own payments: a plain form POST to our server, which creates a Stripe Checkout Session on YOUR
              Stripe account. Works without JavaScript.

              REVOLT PAY (COMING SOON, not available yet): when brand.config `payments.mode` can be
              'revolt-pay', this button becomes a plain link to Revolt's hosted checkout, e.g.
                <a className="button" href={`https://api.revolt.ly/pay/${brand.slug}/${plan.plan}`}>Buy</a>
              with no backend at all. Don't ship that link before Revolt announces Revolt Pay.
            */}
            <form action="/api/checkout" method="post">
              <input type="hidden" name="plan" value={plan.plan} />
              <button className="button" type="submit">Buy {plan.name}</button>
            </form>
          </div>
        ))}
      </section>

      <p className="center muted" style={{ marginTop: 32 }}>
        Your key appears on the next page right after payment. <Link href="/install">How to install</Link>
      </p>
    </>
  );
}
