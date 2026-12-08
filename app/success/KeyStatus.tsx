'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CopyButton } from '@/components/CopyButton';
import type { BuyerOrderStatus } from '@/lib/order-status';

const POLL_FAST_MS = 2_000; // first 30 s
const POLL_SLOW_MS = 5_000;
const GIVE_UP_MS = 3 * 60_000;

export function KeyStatus({ sessionId, initial, supportUrl }: { sessionId: string; initial: BuyerOrderStatus; supportUrl: string }) {
  const [state, setState] = useState<BuyerOrderStatus>(initial);
  const [timedOut, setTimedOut] = useState(false);
  const pending = state.status === 'processing' || state.status === 'awaiting_payment';

  useEffect(() => {
    if (!pending || !sessionId) return;
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    async function poll() {
      try {
        const res = await fetch(`/api/order?session_id=${encodeURIComponent(sessionId)}`, { cache: 'no-store' });
        if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
        const next = (await res.json()) as BuyerOrderStatus;
        if (stopped) return;
        setState(next);
        if (next.status !== 'processing' && next.status !== 'awaiting_payment') return;
      } catch {
        // Network blip: keep polling.
      }
      const elapsed = Date.now() - started;
      if (elapsed > GIVE_UP_MS) { setTimedOut(true); return; }
      timer = setTimeout(poll, elapsed < 30_000 ? POLL_FAST_MS : POLL_SLOW_MS);
    }

    timer = setTimeout(poll, POLL_FAST_MS);
    return () => { stopped = true; clearTimeout(timer); };
  }, [pending, sessionId]);

  if (state.status === 'delivered') {
    const plural = state.keys.length > 1;
    return (
      <>
        <div className="card">
          <h1>Payment received</h1>
          <p className="muted">Here is your {state.planName} key{plural ? 's' : ''}. Save {plural ? 'them' : 'it'} somewhere safe.</p>
          {state.test && (
            <p className="notice warn">
              Test mode: this is a TEST key from a Stripe test payment. It will not activate. Switch to live keys before selling.
            </p>
          )}
          {state.keys.map(key => (
            <div key={key.code} className="key-row">
              <code className="key-code">{key.code}</code>
              <CopyButton text={key.code} />
            </div>
          ))}
          <p className="muted">Duration: {state.keys[0]?.durationLabel}. The time starts when you first activate the key.</p>
        </div>
        <InstallCard />
      </>
    );
  }

  if (state.status === 'not_found') {
    return (
      <div className="card">
        <h1>Order not found</h1>
        <p className="muted">We couldn&apos;t find a paid order for this link. If you were charged, contact support with your payment receipt.</p>
        <a className="button inline" href={supportUrl} target="_blank" rel="noopener noreferrer">Contact support</a>
      </div>
    );
  }

  if (state.status === 'delayed' || timedOut) {
    return (
      <div className="card">
        <h1>Payment received</h1>
        <p>Your key is taking longer than usual. Your payment is safe, we&apos;ve been notified, and your key will appear on this page as soon as it&apos;s ready. Bookmark this page or contact support.</p>
        <div className="key-row">
          <a className="button inline" href={supportUrl} target="_blank" rel="noopener noreferrer">Contact support</a>
          <button type="button" className="button secondary inline" onClick={() => window.location.reload()}>Check again</button>
        </div>
      </div>
    );
  }

  return (
    <div className="card center">
      <div className="spinner" aria-hidden />
      <h1>{state.status === 'awaiting_payment' ? 'Waiting for your payment to clear' : 'Preparing your key'}</h1>
      <p className="muted">
        {state.status === 'awaiting_payment'
          ? 'Your bank is still confirming the payment. This page updates on its own once it clears; you can also bookmark it and come back.'
          : 'This usually takes a few seconds. Keep this page open.'}
      </p>
    </div>
  );
}

function InstallCard() {
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Install</h2>
      <ol className="steps">
        <li>Install the userscript manager and the script (step-by-step guide on the install page).</li>
        <li>Open your course page. The script asks for a key the first time.</li>
        <li>Paste the key above and you&apos;re done.</li>
      </ol>
      <Link className="button" href="/install">Open install guide</Link>
    </div>
  );
}
