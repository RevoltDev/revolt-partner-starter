/**
 * Runs once when the Next.js server starts (next start / next dev / each serverless cold start).
 * Validates brand.config.ts against the Revolt catalog and warns about prices below retail.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { logPriceCheck } = await import('./lib/catalog-check');
  // Don't block startup on the network.
  void logPriceCheck().catch(error => console.warn('[brand.config] price check failed:', (error as Error).message));
}
