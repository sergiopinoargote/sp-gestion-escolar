import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal-page';

export const metadata: Metadata = { title: 'Política de privacidad · SP Gestión Escolar' };

export default function PrivacyPage() {
  return <LegalPage kind="privacy" />;
}
