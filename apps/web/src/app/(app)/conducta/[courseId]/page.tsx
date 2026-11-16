'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, Empty, ErrorNote, inputClass, Loading, Notice, PageHeader, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { Course } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { useCurrentYear } from '@/lib/use-current-year';

interface ConductSheet {
  period: { id: string; name: string; isClosed: boolean };
  canEdit: boolean;
  rows: { enrollmentId: string; student: string; score: number | null; qualitativeCode: string | null; comment: string | null }[];
}

export default function ConductPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const { t } = useI18n();
  const course = useApi<Course>(`/courses/${courseId}`);
  const { year } = useCurrentYear();
  const [periodId, setPeriodId] = useState<string | null>(null);

  useEffect(() => {
    if (year && !periodId) setPeriodId((year.periods.find((p) => !p.isClosed) ?? year.periods[0])?.id ?? null);
  }, [year, periodId]);

  const sheet = useApi<ConductSheet>(periodId ? `/courses/${courseId}/conduct-grades?periodId=${periodId}` : null);

  return (
    <>
      <PageHeader title={course.data ? t('conduct.title', { course: course.data.name }) : t('classes.conduct')} subtitle={t('conduct.subtitle')} />
      {year && periodId && (
        <Tabs
          label={t('common.period')}
          value={periodId}
          onChange={setPeriodId}
          options={year.periods.map((p) => ({ value: p.id, label: p.name }))}
        />
      )}
      {sheet.loading && !sheet.data && <Loading />}
      {sheet.error && <ErrorNote error={sheet.error} onRetry={sheet.reload} />}
      {sheet.data && <ConductForm key={sheet.data.period.id} sheet={sheet.data} courseId={courseId} onSaved={sheet.reload} />}
    </>
  );
}

function ConductForm({ sheet, courseId, onSaved }: { sheet: ConductSheet; courseId: string; onSaved: () => void }) {
  const me = useMe();
  const { t, errorText } = useI18n();
  const conduct = me.country.conduct;
  const [values, setValues] = useState<Record<string, { value: string; comment: string }>>(
    Object.fromEntries(
      sheet.rows.map((r) => [
        r.enrollmentId,
        { value: r.score !== null ? String(r.score) : (r.qualitativeCode ?? ''), comment: r.comment ?? '' },
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const editable = sheet.canEdit;

  if (sheet.rows.length === 0) return <Empty title={t('common.noStudents')} />;

  async function save() {
    const items = Object.entries(values)
      .filter(([, v]) => v.value !== '')
      .map(([enrollmentId, v]) => ({
        enrollmentId,
        ...(conduct.type === 'NUMERIC' ? { score: Number(v.value.replace(',', '.')) } : { qualitativeCode: v.value }),
        comment: v.comment || undefined,
      }));
    if (items.length === 0) {
      setMessage({ tone: 'error', text: t('conduct.missing') });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await api('PUT', `/courses/${courseId}/conduct-grades`, { periodId: sheet.period.id, items });
      setMessage({ tone: 'ok', text: t('conduct.saved') });
      onSaved();
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!editable && <p className="mb-4 text-sm text-muted">{sheet.period.isClosed ? t('conduct.closed') : t('conduct.readOnly')}</p>}
      {message && (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
      <div className="overflow-x-auto rounded-[24px] bg-surface ring-1 ring-line">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="border-b border-line text-left text-muted">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">{t('common.student')}</th>
              <th scope="col" className="px-3 py-3 font-medium">{t('conduct.value')}</th>
              <th scope="col" className="px-5 py-3 font-medium">{t('conduct.comment')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sheet.rows.map((row) => {
              const v = values[row.enrollmentId];
              const set = (patch: Partial<typeof v>) => setValues((all) => ({ ...all, [row.enrollmentId]: { ...v, ...patch } }));
              return (
                <tr key={row.enrollmentId}>
                  <th scope="row" className="px-5 py-2 text-left font-medium text-ink">{row.student}</th>
                  <td className="px-3 py-2">
                    {conduct.type === 'NUMERIC' ? (
                      <input
                        inputMode="numeric"
                        aria-label={`${t('conduct.value')}, ${row.student}`}
                        readOnly={!editable}
                        value={v.value}
                        onChange={(e) => set({ value: e.target.value })}
                        className={`${inputClass} figures w-20 text-center text-base`}
                      />
                    ) : (
                      <select
                        aria-label={`${t('conduct.value')}, ${row.student}`}
                        disabled={!editable}
                        value={v.value}
                        onChange={(e) => set({ value: e.target.value })}
                        className={`${inputClass} w-24`}
                      >
                        <option value="">—</option>
                        {conduct.codes.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="px-5 py-2">
                    <input
                      aria-label={`${t('conduct.comment')}, ${row.student}`}
                      readOnly={!editable}
                      value={v.comment}
                      maxLength={500}
                      onChange={(e) => set({ comment: e.target.value })}
                      className={inputClass}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editable && (
        <Button className="mt-4" onClick={() => void save()} busy={busy}>
          {busy ? t('common.saving') : t('conduct.save')}
        </Button>
      )}
    </>
  );
}
