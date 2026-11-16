'use client';

import { useState } from 'react';
import { Button, ErrorNote, Field, inputClass, Loading, Notice, PageHeader, panelClass, Section } from '@/components/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { GradeLevel, Subject } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { useCurrentYear } from '@/lib/use-current-year';

interface CountryConfig {
  countryCode: string;
  defaultPeriodScheme: string;
  periodSchemes: Record<string, { name: string; periods: { name: string }[] }>;
}

export default function SetupPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('nav.setup')} subtitle={t('setup.subtitle')} />
      <YearSection />
      <GradesSection />
      <SubjectsSection />
    </>
  );
}

function YearSection() {
  const me = useMe();
  const { t, errorText } = useI18n();
  const { year, loading, reload } = useCurrentYear();
  const configs = useApi<CountryConfig[]>('/country-configs');
  const country = configs.data?.find((c) => c.countryCode === me.country.countryCode);
  const thisYear = new Date().getFullYear();
  const [form, setForm] = useState({ name: `${thisYear}-${thisYear + 1}`, scheme: '', start: `${thisYear}-09-01`, end: `${thisYear + 1}-06-30` });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const scheme = form.scheme || country?.defaultPeriodScheme || '';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api('POST', '/academic-years', { name: form.name, periodScheme: scheme, startDate: form.start, endDate: form.end, isCurrent: true });
      setMessage({ tone: 'ok', text: t('setup.yearCreated') });
      await reload();
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={t('setup.year')}>
      {loading && <Loading />}
      {year && (
        <p className="mb-4">
          {t('setup.currentYear', { name: year.name, periods: year.periods.map((p) => p.name).join(', ') })}
        </p>
      )}
      {message && (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
      <form onSubmit={submit} className={`${panelClass} grid gap-4 sm:grid-cols-[1fr_1.4fr_1fr_1fr_auto] sm:items-end`}>
        <Field label={t('setup.yearName')}>
          <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={inputClass} />
        </Field>
        <Field label={t('setup.scheme')}>
          <select value={scheme} onChange={(e) => setForm((f) => ({ ...f, scheme: e.target.value }))} className={inputClass}>
            {Object.entries(country?.periodSchemes ?? {}).map(([key, s]) => (
              <option key={key} value={key}>
                {s.name} ({s.periods.length})
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('setup.start')}>
          <input type="date" required value={form.start} onChange={(e) => setForm((f) => ({ ...f, start: e.target.value }))} className={inputClass} />
        </Field>
        <Field label={t('setup.end')}>
          <input type="date" required value={form.end} onChange={(e) => setForm((f) => ({ ...f, end: e.target.value }))} className={inputClass} />
        </Field>
        <Button type="submit" busy={busy} disabled={!scheme}>
          {busy ? t('common.creating') : t('setup.createYear')}
        </Button>
      </form>
    </Section>
  );
}

function GradesSection() {
  const { t, errorText } = useI18n();
  const grades = useApi<GradeLevel[]>('/grade-levels');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  async function generate() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await api<{ created: number }>('POST', '/grade-levels/generate', {});
      setMessage({ tone: 'ok', text: t('setup.generated', { n: result.created }) });
      await grades.reload();
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      title={t('setup.grades')}
      aside={
        <Button variant="quiet" onClick={() => void generate()} busy={busy}>
          {t('setup.generate')}
        </Button>
      }
    >
      <p className="mb-3 text-sm text-muted">{t('setup.gradesHint')}</p>
      {message && (
        <div className="mb-3">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
      {grades.error && <ErrorNote error={grades.error} onRetry={grades.reload} />}
      {grades.data && grades.data.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {grades.data.map((g) => (
            <li key={g.id} className="rounded-full bg-surface px-3 py-1 text-sm ring-1 ring-line">
              {g.name}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function SubjectsSection() {
  const { t, errorText } = useI18n();
  const subjects = useApi<Subject[]>('/subjects');
  const [form, setForm] = useState({ code: '', name: '', area: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/subjects', { code: form.code, name: form.name, area: form.area || undefined });
      setForm({ code: '', name: '', area: '' });
      await subjects.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={t('setup.subjects')}>
      <form onSubmit={submit} className={`${panelClass} mb-4 grid gap-4 sm:grid-cols-[0.6fr_1.4fr_1fr_auto] sm:items-end`}>
        <Field label={t('setup.code')}>
          <input required maxLength={12} value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} className={inputClass} />
        </Field>
        <Field label={t('common.name')}>
          <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={inputClass} />
        </Field>
        <Field label={t('setup.area')}>
          <input value={form.area} onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))} className={inputClass} />
        </Field>
        <Button type="submit" busy={busy}>
          {t('setup.addSubject')}
        </Button>
        {error && <p role="alert" className="text-sm text-absent sm:col-span-4">{error}</p>}
      </form>
      {subjects.data && subjects.data.length === 0 && <p className="text-sm text-muted">{t('setup.noSubjects')}</p>}
      {subjects.data && subjects.data.length > 0 && (
        <ul className="divide-y divide-line rounded-[24px] bg-surface ring-1 ring-line">
          {subjects.data.map((s) => (
            <li key={s.id} className="flex items-baseline gap-4 px-5 py-2.5">
              <span className="w-24 shrink-0 font-mono text-xs text-muted">{s.code}</span>
              <span className="font-medium text-ink">{s.name}</span>
              {s.area && <span className="text-sm text-muted">{s.area}</span>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
