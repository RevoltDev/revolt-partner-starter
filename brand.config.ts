/**
 * Your storefront in one file. Edit this, then run `npm run check-prices`.
 *
 * - `mode` picks how buyers pay:
 *     'revolt-pay' (default): Revolt takes the payment on its checkout page, embedded on your site or linked.
 *                  No server code, no secrets, no Stripe account. Set your prices and turn Revolt Pay on in
 *                  https://revolt.ly/dashboard/partner → Revolt Pay.
 *     'own-stripe': your own Stripe account + the Revolt Partner API (needs the env vars in .env.example).
 * - `plans[].plan` must be a Revolt plan id (today: 1day, 1week, 1month, 3months, 6months, 1year).
 * - `plans[].priceCents`:
 *     revolt-pay: only a fallback. The real price is the one you set in the dashboard; the storefront loads
 *                 it live (`revoltPay.livePrices`) and `npm run check-prices` warns when they differ.
 *     own-stripe: what YOUR customer pays you. You pay Revolt full retail for every key from your prepaid
 *                 balance, so price at or above retail. `npm run check-prices` (also run before every
 *                 `npm run build`) and the server at startup warn when a price is below retail.
 * - The brand name must not contain "Revolt". Partners sell under their own brand.
 *
 * The file is validated by lib/brand.ts; a mistake fails the build with a readable message.
 */
import type { BrandConfigInput } from './lib/brand-schema';

const brand: BrandConfigInput = {
  mode: 'revolt-pay', // or 'own-stripe'

  name: 'Nova Keys', // TODO: your brand
  tagline: 'Instant license keys, delivered the moment you pay.',
  slug: 'nova', // TODO: your partner slug from the Revolt dashboard

  colors: {
    accent: '#6d5dfc',
    accentText: '#ffffff',
    background: '#0c0c12',
    surface: '#16161f',
    border: '#272733',
    text: '#f3f3f8',
    muted: '#9b9bb0',
  },

  links: {
    supportUrl: 'https://discord.gg/your-invite', // TODO: where customers get help (you own support)
    supportEmail: 'support@example.com', // TODO
    discordUrl: 'https://discord.gg/your-invite', // TODO or null
    websiteUrl: null,
  },

  install: {
    // true = customers install from this site at /install.user.js (it passes your branded script
    // through). After deploying, save https://<your site>/install.user.js in the Revolt dashboard
    // → Branding → "Install link on your own domain" so auto-updates come from your domain too.
    selfHosted: true,
    // null = your branded script, https://api.revolt.ly/p/<slug>/loader.user.js (set its name, logo
    // and colors in the dashboard → Branding). Only set this to override it.
    loaderUrl: null,
    // Optional extra install guide linked from /install, or null.
    instructionsUrl: null,
  },

  legal: {
    sellerName: 'YOUR LEGAL NAME OR COMPANY', // TODO: shown in terms and privacy
    country: 'YOUR COUNTRY', // TODO
    refundWindowDays: 7,
  },

  currency: 'usd',

  // What you sell. Order = display order. Retail today (what Revolt keeps per key):
  // 1day $2.50 · 1week $10 · 1month $25 · 3months $50 · 6months $75 · 1year $100.
  // revolt-pay: these prices are the fallback; your dashboard prices win (Revolt also keeps 5% of your price).
  // own-stripe: GET /v1/partner/catalog (or `npm run check-prices`) is the source of truth for retail.
  plans: [
    { plan: '1week', name: '1 Week', priceCents: 1200, description: 'Try it for a week.' },
    { plan: '1month', name: '1 Month', priceCents: 2900, description: 'Most popular.', highlight: true },
    { plan: '3months', name: '3 Months', priceCents: 5900, description: 'Best value for the semester.' },
  ],

  revoltPay: {
    // true: Buy opens Revolt's checkout in an overlay on your page (buyers stay on your site), with a plain
    // checkout link as the fallback. false: Buy is a plain link to https://pay.revolt.ly/<slug>/<plan>.
    embed: true,
    // Load your live Revolt Pay prices; falls back to plans[].priceCents if that fails.
    livePrices: true,
  },
};

export default brand;
