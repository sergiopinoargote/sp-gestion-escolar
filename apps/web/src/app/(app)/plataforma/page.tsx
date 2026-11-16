'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, Empty, ErrorNote, Field, inputClass, Loading, Notice, PageHeader, panelClass } from '@/components/ui';
import { api, setAccessToken } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/use-api';

interface Institution {
  id: string;
  name: string;
  city: string | null;
  countryCode: 'EC' | 'IT';
  currentYear: string | null;
  courses: number;
  teachers: number;
  students: number;
  directors: { name: string; email: string }[];
}

export default function PlatformPage() {
  const { t, errorText } = useI18n();
  const { reload } = useSession();
  const router = useRouter();
  const list = useApi<Institution[]>('/platform/institutions');
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [entering, setEntering] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function enter(id: string) {
    setEntering(id);
    setError(null);
    try {
      const session = await api<{ accessToken: string }>('POST', `/platform/institutions/${id}/enter`);
      setAccessToken(session.accessToken);
      await reload();
      router.push('/inicio');
    } catch (e) {
      setError(errorText(e));
      setEntering(null);
    }
  }

  return (
    <>
      <PageHeader
        title={t('plat.title')}
        subtitle={t('plat.subtitle')}
        actions={
          <Button variant={creating ? 'quiet' : 'primary'} onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
            {creating ? t('common.cancel') : t('plat.new')}
          </Button>
        }
      />
      {notice && (
        <div className="mb-6">
          <Notice>{notice}</Notice>
        </div>
      )}
      {error && (
        <div className="mb-6">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {creating && (
        <NewInstitution
          onCreated={() => {
            setCreating(false);
            setNotice(t('plat.created'));
            void list.reload();
          }}
        />
      )}
      {list.loading && <Loading />}
      {list.error && <ErrorNote error={list.error} onRetry={list.reload} />}
      {list.data && list.data.length === 0 && <Empty title={t('plat.empty')} />}
      {list.data && list.data.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-[24px] bg-surface ring-1 ring-line">
          {list.data.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
              <div className="min-w-0">
                <p className="font-serif text-lg font-semibold text-ink">{i.name}</p>
                <p className="text-sm text-muted">
                  {t(`plat.${i.countryCode}`)}
                  {i.city ? ` · ${i.city}` : ''} · {i.currentYear ?? t('plat.noYear')}
                </p>
                <p className="text-sm">
                  {t('plat.stats', { courses: i.courses, teachers: i.teachers, students: i.students })}
                </p>
                {i.directors.length > 0 && <p className="text-sm text-muted">{i.directors.map((d) => `${d.name} (${d.email})`).join(', ')}</p>}
              </div>
              <Button onClick={() => void enter(i.id)} busy={entering === i.id} disabled={entering !== null}>
                {entering === i.id ? t('plat.entering') : t('plat.enter')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function NewInstitution({ onCreated }: { onCreated: () => void }) {
  const { t, errorText } = useI18n();
  const [form, setForm] = useState({
    name: '',
    countryCode: 'EC' as 'EC' | 'IT',
    city: '',
    officialCode: '',
    firstName: '',
    lastName: '',
    email: '',
    password: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/platform/institutions', {
        name: form.name,
        countryCode: form.countryCode,
        city: form.city || undefined,
        officialCode: form.officialCode || undefined,
        director: { firstName: form.firstName, lastName: form.lastName, email: form.email, password: form.password },
      });
      onCreated();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${panelClass} mb-8 grid gap-4 sm:grid-cols-2`}>
      <Field label={t('common.name')}>
        <input required value={form.name} onChange={set('name')} className={inputClass} />
      </Field>
      <Field label={t('plat.country')}>
        <select value={form.countryCode} onChange={set('countryCode')} className={inputClass}>
          <option value="EC">{t('plat.EC')}</option>
          <option value="IT">{t('plat.IT')}</option>
        </select>
      </Field>
      <Field label={t('plat.city')}>
        <input value={form.city} onChange={set('city')} className={inputClass} />
      </Field>
      <Field label={t('plat.code')}>
        <input value={form.officialCode} onChange={set('officialCode')} className={inputClass} />
      </Field>
      <h2 className="font-serif text-lg font-semibold text-ink sm:col-span-2">{t('plat.director')}</h2>
      <Field label={t('common.firstName')}>
        <input required value={form.firstName} onChange={set('firstName')} className={inputClass} />
      </Field>
      <Field label={t('common.lastName')}>
        <input required value={form.lastName} onChange={set('lastName')} className={inputClass} />
      </Field>
      <Field label={t('common.email')}>
        <input required type="email" value={form.email} onChange={set('email')} className={inputClass} />
      </Field>
      <Field label={t('common.password')} hint={t('common.passwordHint')}>
        <input required type="password" minLength={10} autoComplete="new-password" value={form.password} onChange={set('password')} className={inputClass} />
      </Field>
      {error && <p role="alert" className="text-sm text-absent sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <Button type="submit" busy={busy}>
          {busy ? t('common.creating') : t('plat.new')}
        </Button>
      </div>
    </form>
  );
}
