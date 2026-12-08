/**
 * Revolt Pay helpers (mode 'revolt-pay'). Pure functions, no secrets: safe to use in client components.
 *
 * In this mode Revolt takes the payment on its own checkout page (https://pay.revolt.ly/<slug>/<plan>),
 * delivers the key and credits your share to your Revolt earnings. Your site only links to (or embeds)
 * that checkout. Docs: https://docs.revolt.ly/docs/partners/revolt-pay
 */

export const PAY_BASE_URL = 'https://pay.revolt.ly';
export const REVOLT_API_URL = 'https://api.revolt.ly';
/** The embed script: opens your checkout in an overlay on your own page. */
export const PAY_SCRIPT_URL = `${PAY_BASE_URL}/pay.js`;

/** Plain checkout link. Works anywhere (no JavaScript needed): the fallback when the embed isn't available. */
export function checkoutUrl(slug: string, plan: string, opts: { email?: string; ref?: string } = {}): string {
  const url = new URL(`${PAY_BASE_URL}/${encodeURIComponent(slug)}/${encodeURIComponent(plan)}`);
  if (opts.email) url.searchParams.set('email', opts.email);
  if (opts.ref) url.searchParams.set('ref', opts.ref);
  return url.toString();
}

/** Link to add time to a key you sold (`{key}` style templates are built by the caller). */
export function extendUrl(slug: string, keyCode: string, extensionPlan: string): string {
  const url = new URL(`${PAY_BASE_URL}/${encodeURIComponent(slug)}/extend`);
  url.searchParams.set('key', keyCode);
  url.searchParams.set('plan', extensionPlan);
  return url.toString();
}

/** Your branded script's install URL (Revolt's script with your name, icon, colors and links). */
export function loaderUrlFor(slug: string): string {
  return `${REVOLT_API_URL}/p/${encodeURIComponent(slug)}/loader.user.js`;
}

/** Public, read-only partner JSON (CORS open, cached ~60 s): your live Revolt Pay plans and prices. */
export function publicPartnerUrl(slug: string): string {
  return `${REVOLT_API_URL}/partners/public/${encodeURIComponent(slug)}`;
}

export interface PublicPartnerPlan { plan: string; label: string; durationMs: number; priceCents: number; checkoutUrl: string }

/** The parts of GET /partners/public/:slug this starter uses. */
export type PublicPartner =
  | { suspended: true; slug: string; name: string }
  | { suspended?: false; slug: string; name: string; pay: { enabled: boolean; keys: PublicPartnerPlan[] } };

/** Light validation of the public JSON. Returns null when it doesn't look right (then the config prices are used). */
export function parsePublicPartner(json: unknown): PublicPartner | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as Record<string, unknown>;
  if (typeof o.slug !== 'string' || typeof o.name !== 'string') return null;
  if (o.suspended === true) return { suspended: true, slug: o.slug, name: o.name };
  const pay = o.pay as Record<string, unknown> | undefined;
  if (!pay || typeof pay.enabled !== 'boolean' || !Array.isArray(pay.keys)) return null;
  const keys = pay.keys.filter((k): k is PublicPartnerPlan => {
    const p = k as Record<string, unknown>;
    return typeof p?.plan === 'string' && /^[a-z0-9]+$/.test(p.plan) && Number.isInteger(p.priceCents) && (p.priceCents as number) > 0
      && typeof p.label === 'string';
  });
  return { slug: o.slug, name: o.name, pay: { enabled: pay.enabled, keys } };
}

/** A plan card on the storefront. */
export interface ShopPlan { plan: string; name: string; priceCents: number; description?: string; highlight?: boolean; checkoutUrl: string }

export interface ConfigPlan { plan: string; name: string; priceCents: number; description?: string; highlight?: boolean }

export type PlansStatus = 'fallback' | 'live' | 'paused' | 'suspended';

/** Plans from brand.config.ts with their checkout links: what the page shows before (or without) live prices. */
export function configShopPlans(slug: string, plans: ConfigPlan[]): ShopPlan[] {
  return plans.map(p => ({ ...p, checkoutUrl: checkoutUrl(slug, p.plan) }));
}

/**
 * Combines brand.config.ts with the live public JSON.
 * - No live data (request failed, bad JSON, slug mismatch): the config plans and prices (`fallback`).
 * - Suspended partner: no plans (`suspended`). Revolt Pay off: no plans (`paused`).
 * - Otherwise only plans that have a live price are shown, at the live price (the checkout charges that
 *   price, so showing anything else would mislead buyers). Names, descriptions and order come from the
 *   config where the plan is listed there; other live plans follow with Revolt's label.
 * Checkout links are always built from your slug, never taken from the response.
 */
export function mergeLivePlans(slug: string, plans: ConfigPlan[], live: PublicPartner | null): { status: PlansStatus; plans: ShopPlan[] } {
  if (!live || live.slug !== slug) return { status: 'fallback', plans: configShopPlans(slug, plans) };
  if (live.suspended) return { status: 'suspended', plans: [] };
  if (!live.pay.enabled || live.pay.keys.length === 0) return { status: 'paused', plans: [] };
  const byPlan = new Map(live.pay.keys.map(k => [k.plan, k]));
  const out: ShopPlan[] = [];
  for (const p of plans) {
    const l = byPlan.get(p.plan);
    if (!l) continue;
    out.push({ ...p, priceCents: l.priceCents, checkoutUrl: checkoutUrl(slug, p.plan) });
    byPlan.delete(p.plan);
  }
  for (const l of byPlan.values()) out.push({ plan: l.plan, name: l.label, priceCents: l.priceCents, checkoutUrl: checkoutUrl(slug, l.plan) });
  return { status: 'live', plans: out };
}

/** Fetches the public JSON with a timeout. Never throws: null means "use the config prices". */
export async function fetchPublicPartner(slug: string, opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {}): Promise<PublicPartner | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 5000);
  try {
    const res = await (opts.fetchImpl ?? fetch)(publicPartnerUrl(slug), { signal: controller.signal, headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    return parsePublicPartner(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
