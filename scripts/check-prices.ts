/**
 * `npm run check-prices`: own-stripe mode warns when a price in brand.config.ts is below Revolt retail
 * (GET /v1/partner/catalog) or a plan id doesn't exist; revolt-pay mode warns when Revolt Pay is off or the
 * fallback prices don't match your dashboard prices. Reads .env.local / .env like Next does. Exits 0 either way: it is a warning,
 * not a gate. Pass --strict to exit 1 on problems (useful in CI).
 */
import { existsSync } from 'node:fs';
import { brand } from '../lib/brand';
import { checkPrices } from '../lib/catalog-check';

for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) process.loadEnvFile(file); // does not override variables already set
}

async function main() {
  const result = await checkPrices();
  if (!result.checked) {
    console.warn(`check-prices: skipped (${result.reason}).`);
  } else if (result.problems.length === 0) {
    console.log(brand.mode === 'revolt-pay' ? 'check-prices: OK, fallback prices match your Revolt Pay prices.' : 'check-prices: OK, every plan is priced at or above Revolt retail.');
  } else {
    for (const problem of result.problems) console.warn(`check-prices: WARNING: ${problem.message}`);
    if (process.argv.includes('--strict')) process.exit(1);
  }
}

main().catch(error => {
  console.error('check-prices:', (error as Error).message);
  process.exit(1);
});
