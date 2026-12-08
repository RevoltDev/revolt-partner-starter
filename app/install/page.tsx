import type { Metadata } from 'next';
import { brand } from '@/lib/brand';

export const metadata: Metadata = { title: 'Install' };

const TAMPERMONKEY = {
  chrome: 'https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo',
  firefox: 'https://addons.mozilla.org/firefox/addon/tampermonkey/',
  edge: 'https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd',
};

/**
 * Install guide. Set `install.loaderUrl` in brand.config.ts to your branded loader once branded scripts
 * launch (a later phase). Until then this page sends buyers to `install.instructionsUrl`.
 */
export default function InstallPage() {
  const { loaderUrl, instructionsUrl } = brand.install;

  return (
    <div className="narrow">
      <h1>Install</h1>
      <p className="lead">About two minutes. You need a desktop browser (Chrome, Edge, Brave or Firefox) and your key.</p>

      <div className="card">
        <ol className="steps">
          <li>
            <strong>Install Tampermonkey</strong> for{' '}
            <a href={TAMPERMONKEY.chrome} target="_blank" rel="noopener noreferrer">Chrome / Brave</a>,{' '}
            <a href={TAMPERMONKEY.edge} target="_blank" rel="noopener noreferrer">Edge</a> or{' '}
            <a href={TAMPERMONKEY.firefox} target="_blank" rel="noopener noreferrer">Firefox</a>.
          </li>
          <li>
            <strong>Chrome, Edge and Brave only:</strong> open <code>chrome://extensions</code> (or <code>edge://extensions</code>),
            turn on <em>Developer mode</em>, then open Tampermonkey&apos;s <em>Details</em> and turn on <em>Allow user scripts</em> if you see it.
          </li>
          <li>
            <strong>Install the script.</strong>{' '}
            {loaderUrl ? (
              <>Click the button below; Tampermonkey opens an install screen. Click <em>Install</em>.</>
            ) : (
              <>Follow the script install step in the guide linked below; Tampermonkey opens an install screen. Click <em>Install</em>.</>
            )}
          </li>
          <li><strong>Open your course</strong> and reload the page. The script asks for a key the first time.</li>
          <li><strong>Paste your key</strong> (from your purchase page or email) and confirm.</li>
        </ol>

        {loaderUrl ? (
          <a className="button" href={loaderUrl}>Install the script</a>
        ) : (
          // PLACEHOLDER until branded loaders launch: link to the official install instructions.
          <a className="button" href={instructionsUrl} target="_blank" rel="noopener noreferrer">Open the install guide</a>
        )}
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Trouble?</h2>
        <ul>
          <li>Nothing happens on the course page: make sure Tampermonkey is enabled and the script is switched on in its dashboard, then reload.</li>
          <li>&quot;Invalid key&quot;: copy the key again without spaces. Keys starting with <code>TEST_</code> are test keys and never activate.</li>
          <li>Still stuck? <a href={brand.links.supportUrl} target="_blank" rel="noopener noreferrer">Contact {brand.name} support</a>.</li>
        </ul>
      </div>
    </div>
  );
}
