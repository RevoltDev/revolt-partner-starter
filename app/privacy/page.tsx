import type { Metadata } from 'next';
import { ContentPage } from '@/components/ContentPage';

export const metadata: Metadata = { title: 'Privacy Policy' };

// Edit content/privacy.md
export default function Page() {
  return <ContentPage name="privacy" />;
}
