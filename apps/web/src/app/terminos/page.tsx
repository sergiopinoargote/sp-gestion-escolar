import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal-page';

export const metadata: Metadata = { title: 'Términos de uso · SP Gestión Escolar' };

export default function TermsPage() {
  return <LegalPage kind="terms" />;
}
