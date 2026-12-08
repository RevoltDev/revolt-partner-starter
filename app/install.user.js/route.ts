import { brand } from '@/lib/brand';
import { loaderUrlFor } from '@/lib/revolt-pay';

/**
 * Your install link on your own domain: https://<your site>/install.user.js.
 *
 * It passes Revolt's branded script through unchanged (your name, icon, colors and links,
 * set in the Revolt dashboard → Branding). After you deploy, save this full URL in the
 * dashboard → Branding → "Install link on your own domain": Revolt checks it serves your
 * script, then shows it to customers and puts it in the script's update links, so installed
 * scripts update through this route too. Keep it deployed.
 *
 * Cached for 5 minutes so new script versions reach customers quickly.
 */
export const revalidate = 300;

export async function GET(): Promise<Response> {
  const upstream = brand.install.loaderUrl ?? loaderUrlFor(brand.slug);
  try {
    const res = await fetch(upstream, { next: { revalidate: 300 } });
    if (!res.ok) return new Response(`Install script unavailable (${res.status}). Try again in a minute.`, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    const script = await res.text();
    return new Response(script, {
      headers: {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('Install script unavailable. Try again in a minute.', { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
