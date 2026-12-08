import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { brand, themeStyle } from '@/lib/brand';
import './globals.css';

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s · ${brand.name}` },
  description: brand.tagline,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" style={themeStyle() as CSSProperties}>
      <body>
        <header className="site-header">
          <div className="container header-row">
            <Link href="/" className="brand-mark">{brand.name}</Link>
            <nav className="nav">
              <Link href="/install">Install</Link>
              <Link href="/faq">FAQ</Link>
              <a href={brand.links.supportUrl} target="_blank" rel="noopener noreferrer">Support</a>
            </nav>
          </div>
        </header>
        <main className="container">{children}</main>
        <footer className="site-footer">
          <div className="container footer-row">
            <span>© {new Date().getFullYear()} {brand.name}</span>
            <nav className="nav">
              <Link href="/terms">Terms</Link>
              <Link href="/privacy">Privacy</Link>
              {brand.links.discordUrl && <a href={brand.links.discordUrl} target="_blank" rel="noopener noreferrer">Discord</a>}
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
