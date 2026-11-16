'use client';

import type { Report } from '@/components/family/types';
import { finalStatusKey } from '@/components/home/family-home';
import { useStudentPicker } from '@/components/student-picker';
import { Button, ErrorNote, Loading, PageHeader } from '@/components/ui';
import { formatGrade } from '@/lib/format';
import { type MessageKey, useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import { useApi } from '@/lib/use-api';

export default function ReportPage() {
  const me = useMe();
  const { t } = useI18n();
  const { student, picker, empty } = useStudentPicker();
  const report = useApi<Report>(student ? `/students/${student.studentId}/report` : null);

  return (
    <>
      <PageHeader
        title={me.country.labels.reportCard ?? t('nav.report')}
        subtitle={t('report.subtitle')}
        actions={report.data && <Button variant="quiet" onClick={() => window.print()}>{t('common.print')}</Button>}
      />
      {empty}
      {picker}
      {report.loading && <Loading />}
      {report.error && <ErrorNote error={report.error} onRetry={report.reload} />}
      {report.data && <ReportCard report={report.data} />}
    </>
  );
}

function ReportCard({ report }: { report: Report }) {
  const me = useMe();
  const { t } = useI18n();
  const locale = me.user.institution.locale;
  const { decimals } = me.country.grading.scale;
  const finalDecimals = me.country.grading.finalDecimals;
  const country = me.country.countryCode;
  const { max, passing } = { max: me.country.grading.scale.max, passing: report.scale.passing };
  const below = (value: number | null) => value !== null && value < passing;
  const barColor = (value: number) => (value < passing ? 'bg-absent' : value >= max * 0.9 ? 'bg-sky' : 'bg-gold');
  const att = report.attendance;
  const present = Math.max(0, att.total - att.absences - att.justified - att.late);
  const segments = [
    { key: 'report.present', n: present, color: 'bg-present' },
    { key: 'report.late', n: att.late, color: 'bg-late' },
    { key: 'report.justified', n: att.justified, color: 'bg-justified' },
    { key: 'report.unjustified', n: att.absences, color: 'bg-absent' },
  ] as const;

  return (
    <article className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12">
        <header className="flex flex-col justify-between gap-8 rounded-[32px] bg-gold p-8 text-night sm:p-10 lg:col-span-7">
          <p className="text-sm font-extrabold">{t('report.year', { school: me.user.institution.name, year: report.academicYear.name })}</p>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <h2 className="font-serif text-5xl leading-[0.95] font-bold tracking-[-0.03em] sm:text-6xl">{report.student.name}</h2>
              <p className="mt-2 font-bold">{report.student.course}</p>
            </div>
            <div className="text-right">
              <p className="figures text-[6.5rem] leading-[0.8] font-black tracking-[-0.05em] sm:text-[8.5rem]">
                {formatGrade(report.overall.average, locale, decimals)}
              </p>
              <p className="mt-3 text-sm font-extrabold">
                {t('report.overall')} · {t(finalStatusKey(report.overall.status, country))}
              </p>
            </div>
          </div>
        </header>

        <section className="flex flex-col gap-5 rounded-[32px] bg-surface p-8 ring-1 ring-line lg:col-span-5">
          <h3 className="text-sm font-bold text-muted">{t('report.attendance')}</h3>
          <p className="figures text-7xl leading-[0.9] font-black tracking-[-0.04em] text-ink">
            {att.rate === null ? '—' : formatGrade(att.rate * 100, locale, 0)}
            <span className="text-3xl"> %</span>
          </p>
          {att.total > 0 && (
            <div role="img" aria-label={t('report.rate')} className="flex h-10 gap-1 overflow-hidden rounded-xl">
              {segments
                .filter((s) => s.n > 0)
                .map((s) => (
                  <span key={s.key} className={`${s.color} h-full`} style={{ flexGrow: s.n }} />
                ))}
            </div>
          )}
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {segments.map((s) => (
              <div key={s.key} className="flex items-center gap-2">
                <span aria-hidden className={`size-3 rounded ${s.color}`} />
                <dt className="text-muted">{t(s.key)}</dt>
                <dd className="figures ml-auto text-lg font-bold text-ink">{s.n}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {report.overall.reasons.length > 0 && (
        <ul className="rounded-[24px] bg-absent/15 px-6 py-4 text-sm text-ink ring-1 ring-absent/40">
          {report.overall.reasons.map((r) => (
            <li key={r}>{t(`reason.${r}` as MessageKey)}</li>
          ))}
        </ul>
      )}

      <section className="rounded-[32px] bg-surface p-6 ring-1 ring-line sm:p-8">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
          <h3 className="font-serif text-3xl font-bold tracking-tight text-ink">{t('setup.subjects')}</h3>
          <p className="text-sm text-muted">{t('report.passLine', { n: formatGrade(passing, locale, 0) })}</p>
        </div>
        <ul>
          {report.subjects.map((s) => {
            const latest = [...s.periods].reverse().find((p) => p.average !== null)?.average ?? null;
            const shown = s.final.finalScore ?? latest;
            return (
              <li key={s.subject} className="grid gap-4 border-t border-line py-5 md:grid-cols-[minmax(0,3fr)_minmax(0,5fr)_minmax(0,2fr)] md:items-center">
                <div>
                  <p className="text-lg font-extrabold text-ink">{s.subject}</p>
                  <p className="text-sm text-muted">{s.teacher}</p>
                  <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                    {s.periods.map((p) => (
                      <span key={p.name}>
                        {p.name}:{' '}
                        <span className={`figures text-sm font-bold ${below(p.average) ? 'text-absent' : 'text-ink'}`}>
                          {formatGrade(p.average, locale, decimals)}
                        </span>
                      </span>
                    ))}
                  </p>
                </div>
                <div role="img" aria-label={`${formatGrade(shown, locale, decimals)} / ${max}`} className="relative h-4 rounded-full bg-white/10">
                  {shown !== null && (
                    <span className={`absolute inset-y-0 left-0 rounded-full ${barColor(shown)}`} style={{ width: `${(shown / max) * 100}%` }} />
                  )}
                  <span aria-hidden className="absolute -top-1.5 h-7 w-0.5 bg-ink/60" style={{ left: `${(passing / max) * 100}%` }} />
                </div>
                <div className="flex items-baseline justify-end gap-3">
                  <span className={`figures text-4xl font-black ${below(shown) ? 'text-absent' : 'text-ink'}`}>
                    {s.final.finalScore !== null
                      ? formatGrade(s.final.finalScore, locale, finalDecimals)
                      : formatGrade(latest, locale, decimals)}
                  </span>
                  <span className="min-w-20 text-xs font-extrabold text-muted">
                    {s.final.finalScore !== null ? t(finalStatusKey(s.final.status, country)) : t('report.current')}
                    {s.final.supplementaryScore !== null && (
                      <span className="block font-semibold">{t('report.recovery', { n: formatGrade(s.final.supplementaryScore, locale, decimals) })}</span>
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-[28px] bg-sky p-7 text-night">
        <h3 className="text-sm font-extrabold">{t('report.conduct')}</h3>
        <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3">
          {report.conduct.map((c) => (
            <div key={c.period}>
              <dt className="text-sm font-semibold">{c.period}</dt>
              <dd className="figures text-4xl font-black">
                {c.score !== null ? formatGrade(c.score, locale, 0) : (c.qualitativeCode ?? '—')}
              </dd>
              {c.comment && <dd className="max-w-xs text-sm font-semibold">«{c.comment}»</dd>}
            </div>
          ))}
        </dl>
      </section>
    </article>
  );
}
