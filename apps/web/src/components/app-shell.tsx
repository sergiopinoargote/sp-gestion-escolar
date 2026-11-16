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
  { href: '/biblioteca', label: 'nav.library', roles: ['DIRECTOR', 'TEACHER', 'STUDENT', 'GUARDIAN', 'SUPER_ADMIN'] },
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

  const initials = `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  const nav = (vertical: boolean) => (
    <nav
      aria-label={t('nav.main')}
      className={
        vertical
          ? 'flex flex-col gap-1'
          : 'flex items-center gap-1 rounded-full bg-surface p-1.5 ring-1 ring-line'
      }
    >
      {items.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            aria-current={active ? 'page' : undefined}
            className={`rounded-full px-4 py-2 text-sm whitespace-nowrap transition-colors ${
              active ? 'bg-gold font-extrabold text-night' : 'font-semibold text-muted hover:text-ink'
            }`}
          >
            {t(item.label)}
          </Link>
        );
      })}
    </nav>
  );

  const userBlock = (vertical: boolean) => (
    <div className="flex items-center gap-3">
      <span aria-hidden title={`${user.firstName} ${user.lastName}`} className="grid size-10 shrink-0 place-items-center rounded-full bg-sky text-sm font-extrabold text-night">
        {initials}
      </span>
      <span className={`${vertical ? 'flex' : 'hidden 2xl:flex'} max-w-[11rem] flex-col text-sm leading-tight`}>
        <span className="truncate font-bold text-ink">
          {user.firstName} {user.lastName}
        </span>
        <span className="truncate text-muted">{roleNames}</span>
      </span>
      <button
        onClick={() => void signOut()}
        className="ml-1 rounded-full px-3 py-2 text-sm font-semibold whitespace-nowrap text-muted ring-1 ring-white/15 hover:text-ink hover:ring-sky"
      >
        {t('nav.signOut')}
      </button>
    </div>
  );

  return (
    <div className="min-h-screen">
      {platform.managing && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-gold px-4 py-2.5 text-sm font-semibold text-night print:hidden sm:px-10">
          <span>{t('shell.managing', { name: user.institution.name })}</span>
          <button
            onClick={() => void backToPlatform()}
            disabled={leaving}
            className="rounded-full bg-night px-4 py-1.5 font-bold text-ink disabled:opacity-60"
          >
            {t('shell.back')}
          </button>
        </div>
      )}

      <header className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 print:hidden sm:px-10 xl:flex-nowrap">
        <Link href={atPlatformHome ? '/plataforma' : '/inicio'} className="flex shrink-0 items-center gap-3">
          <Image src="/logo.png" alt="" width={44} height={44} className="rounded-xl" priority />
          <span className="flex flex-col leading-tight">
            <span className="font-serif text-lg font-bold whitespace-nowrap text-ink">SP Gestión Escolar</span>
            <span className="max-w-[14rem] truncate text-xs font-semibold text-muted">{user.institution.name}</span>
          </span>
        </Link>
        <div className="hidden xl:block">{nav(false)}</div>
        <div className="hidden shrink-0 xl:block">{userBlock(false)}</div>
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          className="rounded-full px-4 py-2 text-sm font-bold text-ink ring-1 ring-white/20 xl:hidden"
        >
          {open ? t('common.close') : t('nav.menu')}
        </button>
        {open && (
          <div id="mobile-nav" className="w-full space-y-5 rounded-[24px] bg-surface p-4 ring-1 ring-line xl:hidden">
            {nav(true)}
            {userBlock(true)}
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 pt-6 pb-16 sm:px-10 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}
