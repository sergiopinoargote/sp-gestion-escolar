'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { AppShell } from '@/components/app-shell';
import { Loading } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

export default function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const { status, me } = useSession();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const atPlatformHome = Boolean(me?.platform?.isAdmin && !me.platform.managing);

  useEffect(() => {
    if (status === 'signed-out') router.replace('/login');
    // El administrador en su panel solo trabaja con instituciones; al gestionar una, no con la lista.
    if (status === 'signed-in' && atPlatformHome && !pathname.startsWith('/plataforma')) router.replace('/plataforma');
    if (status === 'signed-in' && !atPlatformHome && pathname.startsWith('/plataforma')) router.replace('/inicio');
  }, [status, atPlatformHome, pathname, router]);

  if (status !== 'signed-in') {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loading label={t('common.opening')} />
      </div>
    );
  }
  return <AppShell>{children}</AppShell>;
}
