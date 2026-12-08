import 'server-only';
import { brand, formatPrice } from './brand';
import { revolt } from './revolt';
import { fetchPublicPartner, type PublicPartner } from './revolt-pay';

export interface PriceProblem { plan: string; message: string }

/**
 * Checks brand.config.ts prices. own-stripe: against retail (GET /v1/partner/catalog). revolt-pay: against
 * the live Revolt Pay prices from your dashboard (public JSON, no key needed), since those are what buyers pay.
 */
export async function checkPrices(): Promise<{ checked: boolean; problems: PriceProblem[]; reason?: string }> {
  return brand.mode === 'revolt-pay' ? checkPricesAgainstRevoltPay() : checkPricesAgainstCatalog();
}

/** revolt-pay mode: warn when Revolt Pay is off, a plan has no price in the dashboard, or the fallback price differs. */
export async function checkPricesAgainstRevoltPay(live?: PublicPartner | null): Promise<{ checked: boolean; problems: PriceProblem[]; reason?: string }> {
  const data = live === undefined ? await fetchPublicPartner(brand.slug) : live;
  if (!data) return { checked: false, problems: [], reason: `could not load https://api.revolt.ly/partners/public/${brand.slug} (unknown slug, or Revolt Pay not reachable)` };
  if (data.suspended) return { checked: true, problems: [{ plan: '*', message: 'your partner account is suspended: checkout links do not work' }] };
  if (!data.pay.enabled) return { checked: true, problems: [{ plan: '*', message: 'Revolt Pay is off: turn it on in the dashboard (Revolt Pay tab), or buyers see "Sales are paused"' }] };
  const problems: PriceProblem[] = [];
  for (const p of brand.plans) {
    const l = data.pay.keys.find(k => k.plan === p.plan);
    if (!l) problems.push({ plan: p.plan, message: `"${p.plan}" has no Revolt Pay price in your dashboard, so it is hidden on the storefront` });
    else if (l.priceCents !== p.priceCents) problems.push({ plan: p.plan, message: `"${p.plan}" fallback price ${formatPrice(p.priceCents)} differs from your Revolt Pay price ${formatPrice(l.priceCents)} (buyers pay the Revolt Pay price; update brand.config.ts)` });
  }
  return { checked: true, problems };
}

/**
 * Compares brand.config.ts with GET /v1/partner/catalog (always full retail, which is what Revolt charges
 * you). Returns problems; never throws for pricing, so a temporary API outage can't block a deploy.
 */
export async function checkPricesAgainstCatalog(): Promise<{ checked: boolean; problems: PriceProblem[]; reason?: string }> {
  if (!process.env.REVOLT_API_KEY) return { checked: false, problems: [], reason: 'REVOLT_API_KEY is not set' };
  let catalog;
  try {
    catalog = await revolt().catalog();
  } catch (error) {
    return { checked: false, problems: [], reason: `could not load the Revolt catalog (${(error as { code?: string }).code ?? 'error'})` };
  }
  const problems: PriceProblem[] = [];
  for (const p of brand.plans) {
    const retail = catalog.keys.find(k => k.plan === p.plan);
    if (!retail) {
      problems.push({ plan: p.plan, message: `"${p.plan}" is not a Revolt key plan. Valid: ${catalog.keys.map(k => k.plan).join(', ')}` });
    } else if (p.priceCents < retail.priceCents) {
      problems.push({
        plan: p.plan,
        message: `you sell "${p.plan}" for ${formatPrice(p.priceCents)} but Revolt charges you ${formatPrice(retail.priceCents)} retail: you lose ${formatPrice(retail.priceCents - p.priceCents)} per sale (before Stripe fees)`,
      });
    }
  }
  return { checked: true, problems };
}

export async function logPriceCheck(prefix = '[brand.config]'): Promise<void> {
  const result = await checkPrices();
  if (!result.checked) { console.warn(`${prefix} price check skipped: ${result.reason}`); return; }
  if (result.problems.length === 0) { console.info(`${prefix} prices OK (${brand.mode === 'revolt-pay' ? 'matching your Revolt Pay prices' : 'every plan is at or above Revolt retail'})`); return; }
  for (const problem of result.problems) console.warn(`${prefix} WARNING: ${problem.message}`);
}
