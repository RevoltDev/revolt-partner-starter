import rawBrand from '../brand.config';
import { brandSchema, type BrandConfig, type BrandPlan } from './brand-schema';

function load(): BrandConfig {
  const parsed = brandSchema.safeParse(rawBrand);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map(i => `  - ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
  throw new Error(`brand.config.ts is invalid:\n${problems}`);
}

/** Validated brand.config.ts. Importing this fails fast (and fails the build) on a bad config. */
export const brand: BrandConfig = load();

export function findPlan(planId: string): BrandPlan | undefined {
  return brand.plans.find(p => p.plan === planId);
}

export function formatPrice(cents: number, currency = brand.currency): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
}

/** CSS custom properties for the theme, applied on <html>. */
export function themeStyle(): Record<string, string> {
  const c = brand.colors;
  return {
    '--accent': c.accent,
    '--accent-text': c.accentText,
    '--bg': c.background,
    '--surface': c.surface,
    '--border': c.border,
    '--text': c.text,
    '--muted': c.muted,
  };
}
