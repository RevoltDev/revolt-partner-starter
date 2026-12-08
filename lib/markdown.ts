import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { brand } from './brand';

/**
 * Loads content/<name>.md, fills {{PLACEHOLDERS}} from brand.config.ts and renders a small, safe subset of
 * Markdown (headings, paragraphs, lists, bold, italics, inline code, links). Anything fancier: swap in a
 * Markdown library. Text is HTML-escaped before formatting, so the files can't inject markup.
 */
export async function renderContent(name: 'terms' | 'privacy' | 'faq'): Promise<string> {
  const raw = await readFile(path.join(process.cwd(), 'content', `${name}.md`), 'utf8');
  return markdownToHtml(fillPlaceholders(raw));
}

export function fillPlaceholders(text: string): string {
  const values: Record<string, string> = {
    BRAND_NAME: brand.name,
    SITE_URL: process.env.NEXT_PUBLIC_SITE_URL ?? '',
    SUPPORT_URL: brand.links.supportUrl,
    SUPPORT_EMAIL: brand.links.supportEmail ?? brand.links.supportUrl,
    DISCORD_URL: brand.links.discordUrl ?? brand.links.supportUrl,
    SELLER_NAME: brand.legal.sellerName,
    COUNTRY: brand.legal.country,
    REFUND_WINDOW_DAYS: String(brand.legal.refundWindowDays),
    INSTALL_URL: '/install',
    PAYMENT_LINE: brand.mode === 'revolt-pay'
      ? `Payments are processed by Revolt on behalf of ${brand.name}, on a secure checkout page. Your card statement shows "REVOLT*". We never see or store your full card details.`
      : 'Prices are shown in USD and charged by our payment processor (Stripe). We never see or store your full card details.',
    REFUND_LINE: brand.mode === 'revolt-pay'
      ? `Contact ${brand.name} for refunds, not the payment processor. We review refund requests together with our payment processor.`
      : 'We are the seller, so refunds are handled by us, not by any third party.',
  };
  return text.replace(/\{\{([A-Z_]+)\}\}/g, (match, key: string) => values[key] ?? match);
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(text: string): string {
  return escape(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/|mailto:)[^\s)]+)\)/g, '<a href="$2">$1</a>');
}

export function markdownToHtml(md: string): string {
  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  let paragraph: string[] = [];
  const flushParagraph = () => { if (paragraph.length) { out.push(`<p>${inline(paragraph.join(' '))}</p>`); paragraph = []; } };
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };

  for (const line of md.split(/\r?\n/)) {
    if (/^<!--.*-->$/.test(line.trim())) continue; // template notes for the seller
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph(); closeList();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (bullet || numbered) {
      flushParagraph();
      const kind = bullet ? 'ul' : 'ol';
      if (list !== kind) { closeList(); out.push(`<${kind}>`); list = kind; }
      out.push(`<li>${inline((bullet ?? numbered)![1])}</li>`);
    } else if (line.trim() === '') {
      flushParagraph(); closeList();
    } else {
      closeList();
      paragraph.push(line.trim());
    }
  }
  flushParagraph(); closeList();
  return out.join('\n');
}
