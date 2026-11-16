import type { Metadata } from 'next';
import { Fraunces, Manrope } from 'next/font/google';
import { SessionProvider } from '@/lib/session';
import './globals.css';

const serif = Fraunces({ subsets: ['latin'], variable: '--font-fraunces', display: 'swap' });
const sans = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' });

export const metadata: Metadata = {
  title: 'SP Gestión Escolar',
  description: 'Asistencia, tareas y calificaciones de tu institución en un solo lugar.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
