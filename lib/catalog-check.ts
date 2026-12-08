import 'server-only';
import { brand, formatPrice } from './brand';
import { revolt } from './revolt';

export interface PriceProblem { plan: string; message: string }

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
  const result = await checkPricesAgainstCatalog();
  if (!result.checked) { console.warn(`${prefix} price check skipped: ${result.reason}`); return; }
  if (result.problems.length === 0) { console.info(`${prefix} prices OK (every plan is at or above Revolt retail)`); return; }
  for (const problem of result.problems) console.warn(`${prefix} WARNING: ${problem.message}`);
}
