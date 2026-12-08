import type { Metadata } from 'next';
import Link from 'next/link';
import { brand } from '@/lib/brand';

export const metadata: Metadata = { title: 'Thank you', robots: { index: false } };

/**
 * Optional Revolt Pay success page. To use it, set your Success URL in the Revolt dashboard (Revolt Pay) to
 * https://<your-domain>/thanks. Revolt adds `?session_id=cs_…`; this page deliberately ignores it and calls
 * nothing: the buyer already saw the key in the checkout and gets it by email. (Want to show the key here?
 * That needs a server that calls GET /v1/partner/orders/<session id> with your secret key. See the docs.)
 * Leave the Success URL empty to use Revolt's hosted key page instead.
 */
export default function ThanksPage() {
  return (
    <div className="narrow center">
      <h1>Thank you!</h1>
      <p className="lead">Your payment went through. Your key was shown at checkout and is on its way to your email.</p>
      <div className="card">
        <p>Next: install the script and paste your key when it asks.</p>
        <Link className="button" href="/install">Install {brand.name}</Link>
      </div>
      <p className="muted">
        No email after a few minutes? Check your spam folder, then{' '}
        <a href={brand.links.supportUrl} target="_blank" rel="noopener noreferrer">contact support</a>.
      </p>
    </div>
  );
}
