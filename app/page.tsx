import Link from 'next/link';
import Script from 'next/script';
import { RevoltPayPlans } from '@/components/RevoltPayPlans';
import { brand, formatPrice } from '@/lib/brand';
import { PAY_SCRIPT_URL } from '@/lib/revolt-pay';

export default async function StorefrontPage({ searchParams }: { searchParams: Promise<{ cancelled?: string }> }) {
  const { cancelled } = await searchParams;

  return (
    <>
      <section className="center">
        <h1>{brand.name}</h1>
        <p className="lead">{brand.tagline}</p>
      </section>

      {cancelled && <p className="notice">Checkout cancelled. You were not charged.</p>}

      {brand.mode === 'revolt-pay' ? (
        <>
          {/* Revolt Pay embed: opens your checkout in an overlay. Without it, the Buy links still work. */}
          {brand.revoltPay.embed && <Script src={PAY_SCRIPT_URL} data-partner={brand.slug} strategy="afterInteractive" />}
          <RevoltPayPlans
            slug={brand.slug}
            plans={brand.plans}
            embed={brand.revoltPay.embed}
            livePrices={brand.revoltPay.livePrices}
            currency={brand.currency}
            supportUrl={brand.links.supportUrl}
          />
          <p className="center muted" style={{ marginTop: 32 }}>
            Secure checkout. Your key appears right after payment and is emailed to you. <Link href="/install">How to install</Link>
          </p>
        </>
      ) : (
        <>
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
      )}
    </>
  );
}
