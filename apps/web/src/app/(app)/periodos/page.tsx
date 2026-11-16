'use client';

import { useState } from 'react';
import { Button, Empty, ErrorNote, Loading, Notice, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import { useCurrentYear } from '@/lib/use-current-year';

interface CloseResult {
  name: string;
  periodGrades: { total: number; withoutAverage: number; partial: number };
  yearComplete: boolean;
}

export default function PeriodsPage() {
  const me = useMe();
  const { t, errorText } = useI18n();
  const locale = me.user.institution.locale;
  const { year, loading, error, reload } = useCurrentYear();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CloseResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  async function close(periodId: string) {
    setBusy(true);
    setFailure(null);
    try {
      setResult(await api<CloseResult>('POST', `/academic-periods/${periodId}/close`));
      setConfirming(null);
      await reload();
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const nextToClose = year?.periods.find((p) => !p.isClosed);

  return (
    <>
      <PageHeader title={t('nav.periods')} subtitle={t('per.subtitle')} />
      {loading && <Loading />}
      {error && <ErrorNote error={error} onRetry={reload} />}
      {!loading && !year && <Empty title={t('common.noYear')}>{t('common.noYearHint')}</Empty>}
      {result && (
        <div className="mb-6">
          <Notice>
            {t('per.closed', {
              name: result.name,
              total: result.periodGrades.total,
              empty: result.periodGrades.withoutAverage,
              partial: result.periodGrades.partial,
            })}
            {result.yearComplete && ` ${t('per.yearComplete')}`}
          </Notice>
        </div>
      )}
      {year && (
        <ol className="space-y-3">
          {year.periods.map((period) => {
            const isNext = period.id === nextToClose?.id;
            return (
              <li key={period.id} className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] bg-surface px-5 py-4 ring-1 ring-line">
                <div>
                  <p className="font-serif text-lg font-semibold text-ink">{period.name}</p>
                  <p className="text-sm text-muted">
                    {formatDate(period.startDate, locale, { day: 'numeric', month: 'long' })} –{' '}
                    {formatDate(period.endDate, locale, { day: 'numeric', month: 'long', year: 'numeric' })}
                  </p>
                </div>
                {period.isClosed && <span className="text-sm text-muted">{t('common.closed')}</span>}
                {!period.isClosed && !isNext && <span className="text-sm text-muted">{t('per.afterPrevious')}</span>}
                {isNext && confirming !== period.id && (
                  <Button variant="quiet" onClick={() => setConfirming(period.id)}>
                    {t('per.close')}
                  </Button>
                )}
                {isNext && confirming === period.id && (
                  <div className="w-full rounded-md bg-board px-4 py-3 text-sm sm:w-auto">
                    <p className="mb-3 max-w-md">{t('per.confirm', { name: period.name })}</p>
                    {failure && <p role="alert" className="mb-3 text-absent">{failure}</p>}
                    <div className="flex gap-2">
                      <Button variant="danger" busy={busy} onClick={() => void close(period.id)}>
                        {busy ? t('per.closing') : t('per.closeNamed', { name: period.name })}
                      </Button>
                      <Button variant="quiet" onClick={() => setConfirming(null)} disabled={busy}>
                        {t('common.cancel')}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
