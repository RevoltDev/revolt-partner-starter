import { renderContent } from '@/lib/markdown';

/** Renders content/<name>.md (placeholders filled from brand.config.ts). */
export async function ContentPage({ name }: { name: 'terms' | 'privacy' | 'faq' }) {
  const html = await renderContent(name);
  return <article className="prose" dangerouslySetInnerHTML={{ __html: html }} />;
}
