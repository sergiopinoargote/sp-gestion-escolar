'use client';

import Link from 'next/link';
import { formatDate, fullName, todayIn } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { Course } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { useCurrentYear } from '@/lib/use-current-year';
import { ButtonLink, Empty, ErrorNote, Loading, Section } from '../ui';

const DAY = 24 * 60 * 60 * 1000;
const tile = 'rounded-[28px] p-7 flex flex-col justify-between gap-4';

export function DirectorHome() {
  const me = useMe();
  const { t } = useI18n();
  const { locale, timezone } = me.user.institution;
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
  const today = new Date(`${todayIn(timezone)}T12:00:00`).getTime();
  const progress = openPeriod
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((today - new Date(`${openPeriod.startDate}T00:00:00`).getTime()) /
              (new Date(`${openPeriod.endDate}T23:59:59`).getTime() - new Date(`${openPeriod.startDate}T00:00:00`).getTime())) *
              100,
          ),
        ),
      )
    : 100;
  const pendingCount = pending.data?.meta.total ?? 0;

  return (
    <>
      <div className="mb-10 grid gap-4 md:grid-cols-4">
        <article className={`${tile} bg-surface ring-1 ring-line md:col-span-2 md:row-span-2`}>
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-sm font-bold text-muted">{t('home.year', { name: year.name })}</h2>
            <Link href="/periodos" className="text-sm font-bold text-sky hover:underline">
              {t('home.periodsLink')}
            </Link>
          </div>
          {openPeriod ? (
            <div className="flex flex-wrap items-end gap-4">
              <span className="figures text-[7.5rem] leading-[0.85] font-black tracking-[-0.05em] text-gold sm:text-[9rem]">
                {progress}
                <span className="text-5xl">%</span>
              </span>
              <span className="max-w-[13rem] pb-2 text-base leading-snug text-muted">
                {t('home.elapsed', {
                  period: openPeriod.name,
                  date: formatDate(openPeriod.endDate, locale, { day: 'numeric', month: 'long' }),
                })}
              </span>
            </div>
          ) : (
            <p className="font-serif text-3xl font-bold text-ink">{t('common.closed')}</p>
          )}
          <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${year.periods.length}, minmax(0, 1fr))` }}>
            {year.periods.map((p) => {
              const fill = p.isClosed ? 100 : p.id === openPeriod?.id ? progress : 0;
              return (
                <li key={p.id} className="space-y-2">
                  <div className="h-3 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-gold" style={{ width: `${fill}%` }} />
                  </div>
                  <span className={`block text-xs ${p.id === openPeriod?.id ? 'font-bold text-ink' : 'text-muted'}`}>{p.name}</span>
                </li>
              );
            })}
          </ol>
        </article>

        <article className={`${tile} bg-sky text-night`}>
          <h2 className="text-sm font-extrabold">{t('home.students')}</h2>
          <span className="figures text-7xl leading-[0.9] font-black tracking-[-0.04em]">{students}</span>
          <span className="text-sm font-semibold">{t('home.studentsHint', { n: list.length })}</span>
        </article>

        <article className={`${tile} ${pendingCount > 0 ? 'bg-gold text-night' : 'bg-surface text-ink ring-1 ring-line'}`}>
          <h2 className="text-sm font-extrabold">{t('nav.justifications')}</h2>
          <span className="figures text-7xl leading-[0.9] font-black tracking-[-0.04em]">{pendingCount}</span>
          <Link
            href="/justificativos"
            className={`self-start rounded-full px-4 py-2 text-sm font-extrabold ${pendingCount > 0 ? 'bg-night text-ink' : 'ring-1 ring-white/20'}`}
          >
            {t('home.reviewNow')}
          </Link>
        </article>

        <article className={`${tile} bg-surface ring-1 ring-line md:col-span-2`}>
          <h2 className="text-sm font-bold text-muted">{t('home.courses')}</h2>
          <span className="figures text-7xl leading-[0.9] font-black tracking-[-0.04em] text-ink">{list.length}</span>
          <Link href="/cursos" className="self-start text-sm font-bold text-sky hover:underline">
            {t('nav.courses')}
          </Link>
        </article>
      </div>

      {list.length > 0 && (
        <Section title={t('home.courses')}>
          <ul className="space-y-3">
            {list.map((course) => (
              <li key={course.id} className="flex flex-wrap items-center gap-x-10 gap-y-4 rounded-[24px] bg-surface px-7 py-5 ring-1 ring-line">
                <div className="min-w-[12rem]">
                  <p className="font-serif text-3xl font-bold text-ink">{course.name}</p>
                  <p className="text-sm text-muted">
                    {course.tutor ? t('home.tutor', { name: fullName(course.tutor) }) : t('home.noTutor')}
                  </p>
                </div>
                <dl className="flex flex-1 flex-wrap gap-10">
                  <div>
                    <dt className="text-sm text-muted">{t('home.students')}</dt>
                    <dd className="figures text-4xl font-black text-ink">
                      {course.enrolled}
                      {course.capacity !== null && <span className="text-lg text-muted"> / {course.capacity}</span>}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted">{t('home.subjectsCount')}</dt>
                    <dd className="figures text-4xl font-black text-ink">{course.subjects.length}</dd>
                  </div>
                </dl>
                <ButtonLink href={`/cursos/${course.id}`}>{t('home.manageCourse')}</ButtonLink>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
