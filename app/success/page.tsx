import type { Metadata } from 'next';
import { brand } from '@/lib/brand';
import { getBuyerOrderStatus, type BuyerOrderStatus } from '@/lib/order-status';
import { KeyStatus } from './KeyStatus';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your key', robots: { index: false, follow: false } };

/**
 * Stripe redirects here after payment with ?session_id=cs_…
 * The first render reads the stored order on the server; the client then polls /api/order until the
 * webhook has delivered the key. Nothing here buys a key: a fake or replayed URL can only read.
 */
export default async function SuccessPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id: sessionId = '' } = await searchParams;
  let initial: BuyerOrderStatus;
  try {
    initial = await getBuyerOrderStatus(sessionId);
  } catch (error) {
    console.error('[success] status lookup failed:', (error as Error).message);
    initial = { status: 'processing' }; // the client keeps polling
  }

  return (
    <div className="narrow">
      <KeyStatus sessionId={sessionId} initial={initial} supportUrl={brand.links.supportUrl} />
    </div>
  );
}
