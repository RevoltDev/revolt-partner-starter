import { z } from 'zod';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb color');
const httpsUrl = z.string().url().refine(u => u.startsWith('https://'), 'must start with https://');
const nullableUrl = httpsUrl.nullable();

/** Revolt key plan ids (GET /v1/partner/catalog). check-prices verifies them against the live catalog. */
export const PLAN_ID = z.string().regex(/^[a-z0-9]+$/, 'must be a Revolt plan id such as 1week');

export const brandSchema = z.object({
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
  install: z.object({ loaderUrl: nullableUrl, instructionsUrl: httpsUrl }),
  legal: z.object({
    sellerName: z.string().min(1),
    country: z.string().min(1),
    refundWindowDays: z.number().int().min(0).max(365),
  }),
  currency: z.literal('usd'),
  plans: z.array(z.object({
    plan: PLAN_ID,
    name: z.string().min(1).max(40),
    priceCents: z.number().int().min(50, 'Stripe minimum is 50 cents'),
    description: z.string().max(140).optional(),
    highlight: z.boolean().optional(),
  })).min(1).refine(plans => new Set(plans.map(p => p.plan)).size === plans.length, 'each Revolt plan may appear only once'),
  payments: z.object({
    mode: z.literal('own', { message: 'only "own" is supported today; Revolt Pay is coming soon' }),
  }),
});

export type BrandConfigInput = z.input<typeof brandSchema>;
export type BrandConfig = z.output<typeof brandSchema>;
export type BrandPlan = BrandConfig['plans'][number];
