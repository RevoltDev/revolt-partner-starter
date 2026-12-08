/**
 * Your storefront in one file. Edit this, then run `npm run check-prices`.
 *
 * - `plans[].plan` must be a Revolt plan id from GET /v1/partner/catalog
 *   (today: 1day, 1week, 1month, 3months, 6months, 1year).
 * - `plans[].priceCents` is what YOUR customer pays you. You pay Revolt full retail for
 *   every key from your prepaid balance, so price at or above retail. `npm run check-prices`
 *   (also run before every `npm run build`) and the server at startup warn when a price is below retail.
 * - The brand name must not contain "Revolt". Partners sell under their own brand.
 *
 * The file is validated by lib/brand.ts; a mistake fails the build with a readable message.
 */
import type { BrandConfigInput } from './lib/brand-schema';

const brand: BrandConfigInput = {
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
    // Your branded loader URL (https://api.revolt.ly/p/<slug>/loader.user.js) once branded
    // scripts launch. Until then leave it null and the /install page links to instructionsUrl.
    loaderUrl: null,
    instructionsUrl: 'https://revolt.ly/download',
  },

  legal: {
    sellerName: 'YOUR LEGAL NAME OR COMPANY', // TODO: shown in terms and privacy
    country: 'YOUR COUNTRY', // TODO
    refundWindowDays: 7,
  },

  currency: 'usd',

  // What you sell. Order = display order. Retail today (what Revolt charges you):
  // 1day $2.50 · 1week $10 · 1month $25 · 3months $50 · 6months $75 · 1year $100.
  // Prices can change: GET /v1/partner/catalog (or `npm run check-prices`) is the source of truth.
  plans: [
    { plan: '1week', name: '1 Week', priceCents: 1200, description: 'Try it for a week.' },
    { plan: '1month', name: '1 Month', priceCents: 2900, description: 'Most popular.', highlight: true },
    { plan: '3months', name: '3 Months', priceCents: 5900, description: 'Best value for the semester.' },
  ],

  payments: {
    // 'own': your Stripe account + Revolt Partner API (this starter).
    // 'revolt-pay' (Revolt-hosted checkout, no backend needed) is COMING SOON and not supported yet.
    mode: 'own',
  },
};

export default brand;
