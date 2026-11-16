'use client';

import Link from 'next/link';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { Course } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { useCurrentYear } from '@/lib/use-current-year';
import { ButtonLink, Empty, ErrorNote, Loading, Section } from '../ui';

export function DirectorHome() {
  const me = useMe();
  const { t } = useI18n();
  const locale = me.user.institution.locale;
  const { year, loading, error, reload } = useCurrentYear();
  const courses = useApi<Course[]>('/courses');
  const pending = useApi<{ meta: { total: number } }>('/justifications?status=PENDING&pageSize=1');

  if (loading || courses.loading) return <Loading />;
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!year) {
    return (
      <Empty title={t('common.noYear')}>
        <p>{t('common.noYearHint')}</p>
        <div className="mt-4">
          <ButtonLink href="/configuracion" variant="primary">
            {t('nav.setup')}
          </ButtonLink>
        </div>
      </Empty>
    );
  }

  const list = courses.data ?? [];
  const students = list.reduce((sum, c) => sum + c.enrolled, 0);
  const openPeriod = year.periods.find((p) => !p.isClosed);

  return (
    <>
      <Section title={t('home.year', { name: year.name })}>
        <ol className="grid gap-px overflow-hidden rounded-lg bg-line ring-1 ring-line sm:grid-cols-3">
          {year.periods.map((p) => (
            <li key={p.id} className={`bg-white px-5 py-4 ${p.id === openPeriod?.id ? 'shadow-[inset_0_3px_0_var(--color-gold)]' : ''}`}>
              <p className="font-medium text-ink">{p.name}</p>
              <p className="text-sm text-muted">
                {formatDate(p.startDate, locale)} – {formatDate(p.endDate, locale)}
              </p>
              <p className={`mt-2 text-sm ${p.id === openPeriod?.id ? 'font-semibold text-navy' : 'text-muted'}`}>
                {p.isClosed ? t('common.closed') : p.id === openPeriod?.id ? t('home.inProgress') : t('home.notStarted')}
              </p>
            </li>
          ))}
        </ol>
      </Section>

      <Section title={t('home.summary')}>
        <dl className="grid gap-6 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted">{t('home.courses')}</dt>
            <dd className="figures text-4xl font-semibold text-ink">
              <Link href="/cursos" className="hover:text-navy">{list.length}</Link>
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted">{t('home.enrolled')}</dt>
            <dd className="figures text-4xl font-semibold text-ink">{students}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">{t('home.toReview')}</dt>
            <dd className="figures text-4xl font-semibold text-ink">
              <Link href="/justificativos" className="underline decoration-gold decoration-2 underline-offset-4 hover:text-navy">
                {pending.data?.meta.total ?? '—'}
              </Link>
            </dd>
          </div>
        </dl>
      </Section>
    </>
  );
}
