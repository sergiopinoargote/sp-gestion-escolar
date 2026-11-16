'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, setAccessToken } from '@/lib/api';
import { type MessageKey, useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import type { Role } from '@/lib/types';

interface NavItem {
  href: string;
  label: MessageKey;
  roles: Role[];
  /** Solo visible para el administrador de plataforma en su panel (no al gestionar una institución). */
  platformHome?: boolean;
}

const SCHOOL_STAFF: Role[] = ['DIRECTOR', 'SUPER_ADMIN'];

const NAV: NavItem[] = [
  { href: '/plataforma', label: 'nav.platform', roles: ['SUPER_ADMIN'], platformHome: true },
  { href: '/inicio', label: 'nav.home', roles: ['DIRECTOR', 'TEACHER', 'STUDENT', 'GUARDIAN', 'SUPER_ADMIN'] },
  { href: '/clases', label: 'nav.classes', roles: ['TEACHER'] },
  { href: '/cursos', label: 'nav.courses', roles: SCHOOL_STAFF },
  { href: '/usuarios', label: 'nav.users', roles: SCHOOL_STAFF },
  { href: '/configuracion', label: 'nav.setup', roles: SCHOOL_STAFF },
  { href: '/periodos', label: 'nav.periods', roles: SCHOOL_STAFF },
  { href: '/justificativos', label: 'nav.justifications', roles: ['DIRECTOR', 'TEACHER', 'SUPER_ADMIN'] },
  { href: '/tareas', label: 'nav.tasks', roles: ['STUDENT', 'GUARDIAN'] },
  { href: '/boletin', label: 'nav.report', roles: ['STUDENT', 'GUARDIAN'] },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, signOut, reload } = useSession();
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  if (!me) return null;

  const { user } = me;
  const platform = me.platform ?? { isAdmin: false, managing: false, homeInstitutionId: user.institution.id };
  // En su propio panel, el administrador de plataforma solo ve la lista de instituciones.
  const atPlatformHome = platform.isAdmin && !platform.managing;
  const items = NAV.filter((item) =>
    atPlatformHome ? item.platformHome : !item.platformHome && item.roles.some((role) => user.roles.includes(role)),
  );
  const roleNames = user.roles.map((role) => t(`role.${role}` as MessageKey)).join(', ');

  async function backToPlatform() {
    setLeaving(true);
    const session = await api<{ accessToken: string }>('POST', '/platform/leave');
    setAccessToken(session.accessToken);
    await reload();
    setLeaving(false);
    router.push('/plataforma');
  }

  const nav = (
    <nav aria-label={t('nav.main')} className="flex flex-col gap-0.5">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            aria-current={active ? 'page' : undefined}
            className={`relative rounded-md px-3 py-2 text-[0.95rem] transition-colors ${
              active ? 'bg-navy-soft text-white' : 'text-white/70 hover:bg-white/5 hover:text-white'
            }`}
          >
            {active && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-gold" />}
            {t(item.label)}
          </Link>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="border-t border-white/10 pt-4 text-sm">
      <p className="font-medium text-white">
        {user.firstName} {user.lastName}
      </p>
      <p className="text-white/55">{roleNames}</p>
      <button onClick={() => void signOut()} className="mt-3 text-white/70 underline-offset-2 hover:text-white hover:underline">
        {t('nav.signOut')}
      </button>
    </div>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15.5rem_1fr] print:block">
      <aside className="hidden flex-col gap-8 bg-ink px-4 py-6 print:!hidden lg:sticky lg:top-0 lg:flex lg:h-screen">
        <Link href={atPlatformHome ? '/plataforma' : '/inicio'} className="flex items-center gap-3 px-1">
          <Image src="/logo.png" alt="" width={44} height={44} className="rounded-lg" priority />
          <span className="leading-tight">
            <span className="block font-serif text-lg font-semibold text-gold">SP Gestión Escolar</span>
            <span className="block text-xs text-white/55">{user.institution.name}</span>
          </span>
        </Link>
        <div className="flex-1">{nav}</div>
        {footer}
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between bg-ink px-4 py-3 print:hidden lg:hidden">
        <Link href={atPlatformHome ? '/plataforma' : '/inicio'} className="flex items-center gap-2.5">
          <Image src="/logo.png" alt="" width={34} height={34} className="rounded-md" priority />
          <span className="font-serif font-semibold text-gold">SP Gestión Escolar</span>
        </Link>
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          className="rounded-md px-3 py-1.5 text-sm text-white ring-1 ring-white/25"
        >
          {open ? t('common.close') : t('nav.menu')}
        </button>
      </header>
      {open && (
        <div id="mobile-nav" className="sticky top-[58px] z-10 space-y-4 bg-ink px-4 pb-5 print:hidden lg:hidden">
          {nav}
          {footer}
        </div>
      )}

      <div>
        {platform.managing && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-gold/25 px-4 py-2.5 text-sm text-ink print:hidden sm:px-8">
            <span>{t('shell.managing', { name: user.institution.name })}</span>
            <button
              onClick={() => void backToPlatform()}
              disabled={leaving}
              className="font-semibold underline underline-offset-2 disabled:opacity-60"
            >
              {t('shell.back')}
            </button>
          </div>
        )}
        <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 lg:py-10 print:max-w-none print:p-0">{children}</main>
      </div>
    </div>
  );
}
