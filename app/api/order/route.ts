import { NextResponse } from 'next/server';
import { getBuyerOrderStatus } from '@/lib/order-status';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/order?session_id=cs_… → the buyer's order status, polled by the success page.
 * Read only: it never calls Revolt and never buys a key.
 */
export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get('session_id') ?? '';
  const status = await getBuyerOrderStatus(sessionId);
  return NextResponse.json(status, {
    status: status.status === 'not_found' ? 404 : 200,
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
}
