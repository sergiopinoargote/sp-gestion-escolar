'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

const field =
  'h-14 w-full rounded-2xl border-2 border-[#d5d0c2] bg-white px-4 text-base text-night focus:border-night focus:outline-none';

export default function LoginPage() {
  const { status, signIn } = useSession();
  const { t, errorText } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === 'signed-in') router.replace('/inicio');
  }, [status, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-night px-6 py-10 sm:px-12 lg:px-16">
      <span
        aria-hidden
        className="pointer-events-none absolute -bottom-40 -left-10 font-serif text-[22rem] leading-[0.8] font-black tracking-[-0.06em] text-transparent select-none sm:text-[38rem]"
        style={{ WebkitTextStroke: '2px rgb(237 202 107 / 0.16)' }}
      >
        SP
      </span>

      <div className="relative mx-auto grid min-h-[calc(100vh-5rem)] max-w-7xl gap-12 lg:grid-cols-12 lg:items-center">
        <section className="flex flex-col justify-between gap-12 lg:col-span-7 lg:self-stretch lg:py-4">
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="SP Gestión Escolar" width={56} height={56} className="rounded-2xl" priority />
            <span className="text-[15px] font-bold tracking-wide text-ink">SP Gestión Escolar</span>
          </div>
          <div className="space-y-7">
            <h1 className="font-serif text-5xl leading-[0.95] font-bold tracking-[-0.03em] text-ink sm:text-7xl xl:text-8xl">
              {t('login.headline')}
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-muted">{t('login.body')}</p>
          </div>
          <div aria-hidden className="hidden flex-wrap gap-3 sm:flex">
            <span className="flex items-center gap-4 rounded-2xl bg-gold px-5 py-3 text-night shadow-2xl shadow-black/40 -rotate-2">
              <span className="font-serif text-4xl leading-none font-black">8,59</span>
              <span className="text-xs leading-snug font-bold">
                {t('report.overall')}
                <br />
                <span className="opacity-75">8.º EGB A</span>
              </span>
            </span>
            <span className="flex gap-1.5 rounded-2xl bg-surface p-3 ring-1 ring-line rotate-2">
              {(['P', 'P', 'A', 'P', 'P'] as const).map((s, i) => (
                <span
                  key={i}
                  className={`grid size-9 place-items-center rounded-xl text-sm font-extrabold text-night ${s === 'A' ? 'bg-absent' : 'bg-present'}`}
                >
                  {s}
                </span>
              ))}
            </span>
          </div>
        </section>

        <section className="lg:col-span-5">
          <form
            onSubmit={submit}
            noValidate
            className="mx-auto w-full max-w-md space-y-5 rounded-[28px] bg-ink p-8 text-night shadow-2xl shadow-black/50 sm:p-10"
          >
            <div className="space-y-2">
              <h2 className="font-serif text-4xl font-bold tracking-tight">{t('login.title')}</h2>
              <p className="text-sm text-[#4a5567]">{t('login.subtitle')}</p>
            </div>
            <label className="block space-y-2">
              <span className="text-sm font-bold">{t('common.email')}</span>
              <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-bold">{t('common.password')}</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={field}
              />
            </label>
            {error && (
              <p role="alert" className="rounded-xl bg-[#b4443c]/10 px-4 py-2.5 text-sm font-semibold text-[#9b2f27]">
                {error}
              </p>
            )}
            <Button
              type="submit"
              busy={busy}
              disabled={!email || !password}
              className="h-14 w-full !rounded-2xl !bg-night text-base !text-ink hover:!bg-[#16284a]"
            >
              {busy ? t('login.submitting') : t('login.submit')}
            </Button>
            <p className="text-xs leading-relaxed text-[#4a5567]">{t('login.legal')}</p>
          </form>
          <nav aria-label={t('legal.terms')} className="mx-auto mt-5 flex max-w-md flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-semibold">
            <Link href="/privacidad" className="text-muted underline-offset-4 hover:text-ink hover:underline">
              {t('legal.privacy')}
            </Link>
            <Link href="/terminos" className="text-muted underline-offset-4 hover:text-ink hover:underline">
              {t('legal.terms')}
            </Link>
          </nav>
        </section>
      </div>
    </main>
  );
}
