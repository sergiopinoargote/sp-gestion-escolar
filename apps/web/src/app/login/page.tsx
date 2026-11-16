'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, Field, inputClass } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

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
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-ink px-14 py-14 text-white lg:flex lg:flex-col lg:justify-between">
        <Image src="/logo.png" alt="SP Gestión Escolar" width={96} height={96} className="rounded-2xl" priority />
        <div className="max-w-md">
          <p className="font-serif text-[2.6rem] leading-[1.12] font-semibold text-gold">
            {t('login.headline')}
          </p>
          <p className="mt-5 text-[1.05rem] leading-relaxed text-white/70">
            {t('login.body')}
          </p>
        </div>
        <p className="text-sm text-white/45">SP Gestión Escolar</p>
        <span aria-hidden className="pointer-events-none absolute -right-24 bottom-24 font-serif text-[22rem] leading-none font-bold text-white/[0.035]">
          SP
        </span>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Image src="/logo.png" alt="" width={52} height={52} className="rounded-xl" priority />
            <span className="font-serif text-xl font-semibold text-ink">SP Gestión Escolar</span>
          </div>
          <h1 className="font-serif text-3xl font-semibold text-ink">{t('login.title')}</h1>
          <p className="mt-2 text-sm text-muted">{t('login.subtitle')}</p>

          <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
            <Field label={t('common.email')}>
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('common.password')}>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </Field>
            {error && (
              <p role="alert" className="text-sm text-absent">
                {error}
              </p>
            )}
            <Button type="submit" busy={busy} disabled={!email || !password} className="w-full py-2.5">
              {busy ? t('login.submitting') : t('login.submit')}
            </Button>
          </form>
        </div>
      </section>
    </main>
  );
}
