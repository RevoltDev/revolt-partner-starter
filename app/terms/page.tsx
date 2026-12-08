import type { Metadata } from 'next';
import { ContentPage } from '@/components/ContentPage';

export const metadata: Metadata = { title: 'Terms of Sale' };

// Edit content/terms.md
export default function Page() {
  return <ContentPage name="terms" />;
}
