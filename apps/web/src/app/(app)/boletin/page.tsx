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
  const periods = report.subjects[0]?.periods.map((p) => p.name) ?? [];
  const below = (value: number | null) => value !== null && value < report.scale.passing;

  return (
    <article className="overflow-hidden rounded-lg bg-white ring-1 ring-line">
      <header className="flex flex-wrap items-end justify-between gap-6 border-b-2 border-ink px-6 py-6 sm:px-8">
        <div>
          <p className="text-sm text-muted">{t('report.year', { school: me.user.institution.name, year: report.academicYear.name })}</p>
          <h2 className="mt-1 font-serif text-3xl font-semibold text-ink">{report.student.name}</h2>
          <p className="text-muted">{report.student.course}</p>
        </div>
        <div className="text-right">
          <p className="text-sm text-muted">{t('report.overall')}</p>
          <p className={`figures text-6xl leading-none font-semibold ${below(report.overall.average) ? 'text-absent' : 'text-ink'}`}>
            {formatGrade(report.overall.average, locale, decimals)}
          </p>
          <p className="mt-2 text-sm font-medium">{t(finalStatusKey(report.overall.status, country))}</p>
        </div>
      </header>

      {report.overall.reasons.length > 0 && (
        <ul className="border-b border-line bg-board/60 px-6 py-3 text-sm sm:px-8">
          {report.overall.reasons.map((r) => (
            <li key={r}>{t(`reason.${r}` as MessageKey)}</li>
          ))}
        </ul>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[38rem] border-collapse text-sm">
          <caption className="sr-only">{t('report.caption')}</caption>
          <thead>
            <tr className="border-b border-line text-muted">
              <th scope="col" className="px-6 py-3 text-left font-medium sm:px-8">{t('report.subject')}</th>
              {periods.map((name) => (
                <th key={name} scope="col" className="px-3 py-3 text-right font-medium">{name}</th>
              ))}
              <th scope="col" className="border-l border-line px-4 py-3 text-right font-semibold text-ink">{t('report.final')}</th>
              <th scope="col" className="px-6 py-3 text-left font-medium sm:px-8">{t('report.status')}</th>
            </tr>
          </thead>
          <tbody>
            {report.subjects.map((s) => (
              <tr key={s.subject} className="border-b border-line last:border-0">
                <th scope="row" className="px-6 py-3 text-left font-normal sm:px-8">
                  <span className="block font-medium text-ink">{s.subject}</span>
                  <span className="text-xs text-muted">{s.teacher}</span>
                </th>
                {s.periods.map((p) => (
                  <td key={p.name} className="px-3 py-3 text-right">
                    <span className={`figures text-lg ${below(p.average) ? 'text-absent' : 'text-ink'} ${p.locked ? '' : 'opacity-80'}`}>
                      {formatGrade(p.average, locale, decimals)}
                    </span>
                    {p.qualitativeCode && <span className="block text-[0.7rem] text-muted">{p.qualitativeCode}</span>}
                  </td>
                ))}
                <td className="border-l border-line px-4 py-3 text-right">
                  <span className={`figures text-2xl font-semibold ${below(s.final.finalScore) ? 'text-absent' : 'text-ink'}`}>
                    {formatGrade(s.final.finalScore, locale, finalDecimals)}
                  </span>
                  {s.final.supplementaryScore !== null && (
                    <span className="block text-[0.7rem] text-muted">
                      {t('report.recovery', { n: formatGrade(s.final.supplementaryScore, locale, decimals) })}
                    </span>
                  )}
                </td>
                <td className="px-6 py-3 sm:px-8">{t(finalStatusKey(s.final.status, country))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <footer className="grid gap-8 border-t border-line bg-board/40 px-6 py-6 sm:grid-cols-2 sm:px-8">
        <div>
          <h3 className="font-serif text-lg font-semibold text-ink">{t('report.conduct')}</h3>
          <dl className="mt-2 space-y-1 text-sm">
            {report.conduct.map((c) => (
              <div key={c.period} className="flex justify-between gap-4">
                <dt className="text-muted">{c.period}</dt>
                <dd className="figures text-base">{c.score !== null ? formatGrade(c.score, locale, 0) : (c.qualitativeCode ?? '—')}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h3 className="font-serif text-lg font-semibold text-ink">{t('report.attendance')}</h3>
          <dl className="mt-2 space-y-1 text-sm">
            {(
              [
                ['report.rate', report.attendance.rate === null ? '—' : `${formatGrade(report.attendance.rate * 100, locale, 1)} %`],
                ['report.unjustified', report.attendance.absences],
                ['report.justified', report.attendance.justified],
                ['report.late', report.attendance.late],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-muted">{t(label)}</dt>
                <dd className="figures text-base">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </footer>
    </article>
  );
}
