import type { Metadata } from 'next';
import { ContentPage } from '@/components/ContentPage';

export const metadata: Metadata = { title: 'FAQ' };

// Edit content/faq.md
export default function Page() {
  return <ContentPage name="faq" />;
}
