import { z } from 'zod';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb color');
const httpsUrl = z.string().url().refine(u => u.startsWith('https://'), 'must start with https://');
const nullableUrl = httpsUrl.nullable();

/** Revolt key plan ids (GET /v1/partner/catalog). check-prices verifies them against the live catalog. */
export const PLAN_ID = z.string().regex(/^[a-z0-9]+$/, 'must be a Revolt plan id such as 1week');

export const SHOP_MODES = ['revolt-pay', 'own-stripe'] as const;
export type ShopMode = (typeof SHOP_MODES)[number];

export const brandSchema = z.object({
  /**
   * 'revolt-pay': Revolt takes the payment on its checkout page (embedded on your site or linked); no server
   *               code, no secrets, no Stripe account. Your share goes to your Revolt earnings.
   * 'own-stripe': your own Stripe account + the Revolt Partner API (prepaid balance). Needs the env vars.
   */
  mode: z.enum(SHOP_MODES, { message: 'mode must be "revolt-pay" or "own-stripe"' }),
  name: z.string().trim().min(2).max(32).refine(n => !/revolt/i.test(n), {
    message: 'must not contain "Revolt": partners sell under their own brand (partner rules)',
  }),
  tagline: z.string().max(140),
  slug: z.string().regex(/^[a-z0-9-]{3,32}$/, 'must be your 3-32 character partner slug (a-z, 0-9, -)'),
  colors: z.object({ accent: hex, accentText: hex, background: hex, surface: hex, border: hex, text: hex, muted: hex }),
  links: z.object({
    supportUrl: httpsUrl,
    supportEmail: z.string().email().nullable(),
    discordUrl: nullableUrl,
    websiteUrl: nullableUrl,
  }),
  install: z.object({
    /** Serve the install script from this site at /install.user.js (a pass-through of the Revolt one). */
    selfHosted: z.boolean().default(true),
    /** Override for your branded script's install URL. null = https://api.revolt.ly/p/<slug>/loader.user.js. */
    loaderUrl: nullableUrl.default(null),
    /** Optional extra install guide linked from /install. */
    instructionsUrl: nullableUrl.default(null),
  }),
  legal: z.object({
    sellerName: z.string().min(1),
    country: z.string().min(1),
    refundWindowDays: z.number().int().min(0).max(365),
  }),
  currency: z.literal('usd'),
  plans: z.array(z.object({
    plan: PLAN_ID,
    name: z.string().min(1).max(40),
    /** own-stripe: what your customer pays you. revolt-pay: the fallback shown if live prices can't be loaded. */
    priceCents: z.number().int().min(50, 'Stripe minimum is 50 cents'),
    description: z.string().max(140).optional(),
    highlight: z.boolean().optional(),
  })).min(1).refine(plans => new Set(plans.map(p => p.plan)).size === plans.length, 'each Revolt plan may appear only once'),
  /** Only used in 'revolt-pay' mode. */
  revoltPay: z.object({
    /** Open checkout in an overlay on your page (https://pay.revolt.ly/pay.js). false = plain links to the checkout page. */
    embed: z.boolean().default(true),
    /** Load your live prices from https://api.revolt.ly/partners/public/<slug>; `plans[].priceCents` is the fallback. */
    livePrices: z.boolean().default(true),
  }).default({ embed: true, livePrices: true }),
});

export type BrandConfigInput = z.input<typeof brandSchema>;
export type BrandConfig = z.output<typeof brandSchema>;
export type BrandPlan = BrandConfig['plans'][number];
