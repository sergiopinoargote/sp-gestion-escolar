'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, Empty, ErrorNote, Field, inputClass, Loading, Notice, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { formatGrade, todayIn } from '@/lib/format';
import { useMe } from '@/lib/session';
import { useApi } from '@/lib/use-api';
import { useCurrentYear } from '@/lib/use-current-year';

interface Gradebook {
  courseSubject: { id: string; subject: string; course: string };
  period: { id: string; name: string; isClosed: boolean };
  scale: { min: number; max: number; passing: number; decimals: number };
  columns: { id: string; title: string; categoryCode: string; category: string; maxScore: number; assignmentId: string | null }[];
  rows: {
    enrollmentId: string;
    student: string;
    scores: Record<string, number | 'EXEMPT' | null>;
    result: {
      average: number | null;
      qualitativeCode: string | null;
      isPartial: boolean;
      overrideScore: number | null;
      locked: boolean;
    };
  }[];
}

const cellKey = (columnId: string, enrollmentId: string) => `${columnId}|${enrollmentId}`;

export default function GradebookPage() {
  const { courseSubjectId } = useParams<{ courseSubjectId: string }>();
  const me = useMe();
  const { t } = useI18n();
  const locale = me.user.institution.locale;
  const { year, loading: yearLoading, error: yearError } = useCurrentYear();
  const [periodId, setPeriodId] = useState<string | null>(null);

  useEffect(() => {
    if (year && !periodId) setPeriodId((year.periods.find((p) => !p.isClosed) ?? year.periods[0])?.id ?? null);
  }, [year, periodId]);

  const book = useApi<Gradebook>(periodId ? `/course-subjects/${courseSubjectId}/gradebook?periodId=${periodId}` : null);

  if (yearLoading) return <Loading />;
  if (yearError) return <ErrorNote error={yearError} />;
  if (!year) return <Empty title={t('common.noYear')} />;

  return (
    <>
      <PageHeader
        title={book.data ? `${book.data.courseSubject.subject} · ${book.data.courseSubject.course}` : t('gb.title')}
        subtitle={
          book.data
            ? t('gb.scale', { min: book.data.scale.min, max: book.data.scale.max, pass: formatGrade(book.data.scale.passing, locale, 0) })
            : undefined
        }
      />
      <div role="tablist" aria-label={t('common.period')} className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {year.periods.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={periodId === p.id}
            onClick={() => setPeriodId(p.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${periodId === p.id ? 'border-navy text-ink' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {p.name}
            {p.isClosed && <span className="ml-1.5 text-xs text-muted">{t('gb.closedSuffix')}</span>}
          </button>
        ))}
      </div>
      {book.loading && !book.data && <Loading />}
      {book.error && <ErrorNote error={book.error} onRetry={book.reload} />}
      {book.data && (
        <Ledger
          key={book.data.period.id + book.data.columns.length}
          book={book.data}
          locale={locale}
          categories={year.gradeCategories}
          timezone={me.user.institution.timezone}
          onChanged={book.reload}
        />
      )}
    </>
  );
}

function Ledger(props: {
  book: Gradebook;
  locale: string;
  timezone: string;
  categories: { id: string; code: string; name: string }[];
  onChanged: () => void;
}) {
  const { book, locale } = props;
  const { t, errorText } = useI18n();
  const readOnly = book.period.isClosed;
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const decimal = new Intl.NumberFormat(locale).format(1.5).charAt(1);

  const shown = (columnId: string, enrollmentId: string, value: number | 'EXEMPT' | null | undefined) => {
    const key = cellKey(columnId, enrollmentId);
    if (key in draft) return draft[key];
    if (value === null || value === undefined || value === 'EXEMPT') return '';
    return String(value).replace('.', decimal);
  };

  async function save() {
    const byColumn = new Map<string, { enrollmentId: string; score: number | null }[]>();
    for (const [key, text] of Object.entries(draft)) {
      const [columnId, enrollmentId] = key.split('|');
      const column = book.columns.find((c) => c.id === columnId)!;
      const trimmed = text.trim().replace(',', '.');
      const score = trimmed === '' ? null : Number(trimmed);
      if (score !== null && (Number.isNaN(score) || score < 0 || score > column.maxScore)) {
        setMessage({ tone: 'error', text: t('gb.range', { title: column.title, max: column.maxScore }) });
        return;
      }
      byColumn.set(columnId, [...(byColumn.get(columnId) ?? []), { enrollmentId, score }]);
    }
    setBusy(true);
    setMessage(null);
    try {
      for (const [columnId, grades] of byColumn) await api('PUT', `/grade-items/${columnId}/grades`, { grades });
      setDraft({});
      setMessage({ tone: 'ok', text: t('gb.saved') });
      props.onChanged();
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  const pending = Object.keys(draft).length;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {readOnly
            ? t('gb.frozen')
            : pending > 0
              ? pending === 1
                ? t('gb.unsavedOne')
                : t('gb.unsaved', { n: pending })
              : t('gb.hint')}
        </p>
        {!readOnly && (
          <div className="flex gap-2">
            <Button variant="quiet" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
              {t('gb.add')}
            </Button>
            <Button onClick={() => void save()} busy={busy} disabled={pending === 0}>
              {busy ? t('common.saving') : t('gb.save')}
            </Button>
          </div>
        )}
      </div>
      {message && (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
      {adding && !readOnly && (
        <NewColumn
          courseSubjectId={book.courseSubject.id}
          periodId={book.period.id}
          categories={props.categories}
          today={todayIn(props.timezone)}
          onCreated={() => {
            setAdding(false);
            props.onChanged();
          }}
        />
      )}
      {book.rows.length === 0 ? (
        <Empty title={t('common.noStudents')} />
      ) : (
        <div className="overflow-x-auto rounded-lg bg-white ring-1 ring-line">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">{t('gb.caption', { period: book.period.name })}</caption>
            <thead>
              <tr className="border-b border-line align-bottom">
                <th scope="col" className="sticky left-0 z-10 bg-white px-4 py-3 text-left font-medium text-muted">
                  {t('common.student')}
                </th>
                {book.columns.map((c) => (
                  <th key={c.id} scope="col" className="min-w-[6.5rem] px-2 py-3 text-center font-medium">
                    <span className="block text-ink">{c.title}</span>
                    <span className="block text-xs font-normal text-muted">
                      {c.category} · {t('gb.outOf', { n: c.maxScore })}
                    </span>
                  </th>
                ))}
                <th scope="col" className="min-w-[7rem] bg-board/60 px-4 py-3 text-right font-semibold text-ink">
                  {t('gb.average')}
                </th>
              </tr>
            </thead>
            <tbody>
              {book.rows.map((row) => {
                const average = row.result.overrideScore ?? row.result.average;
                const failing = average !== null && average < book.scale.passing;
                return (
                  <tr key={row.enrollmentId} className="border-b border-line last:border-0">
                    <th scope="row" className="sticky left-0 z-10 bg-white px-4 py-2 text-left font-medium whitespace-nowrap text-ink">
                      {row.student}
                    </th>
                    {book.columns.map((c) => {
                      const value = row.scores[c.id];
                      if (value === 'EXEMPT') {
                        return (
                          <td key={c.id} className="px-2 py-2 text-center text-xs text-muted">
                            {t('gb.exempt')}
                          </td>
                        );
                      }
                      const key = cellKey(c.id, row.enrollmentId);
                      return (
                        <td key={c.id} className="px-2 py-1.5 text-center">
                          <input
                            inputMode="decimal"
                            aria-label={`${c.title}, ${row.student}`}
                            readOnly={readOnly}
                            value={shown(c.id, row.enrollmentId, value)}
                            onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                            className={`figures w-16 rounded-md border px-2 py-1 text-center text-base ${
                              key in draft ? 'border-gold-muted bg-gold/15' : 'border-transparent hover:border-line'
                            } read-only:hover:border-transparent focus:border-navy-soft focus:outline-none`}
                          />
                        </td>
                      );
                    })}
                    <td className="bg-board/60 px-4 py-2 text-right whitespace-nowrap">
                      <span className={`figures text-xl font-semibold ${failing ? 'text-absent' : 'text-ink'}`}>
                        {formatGrade(average, locale, book.scale.decimals)}
                      </span>
                      {row.result.qualitativeCode && <span className="ml-2 text-xs text-muted">{row.result.qualitativeCode}</span>}
                      {row.result.isPartial && <span className="block text-xs text-muted">{t('gb.partial')}</span>}
                      {row.result.overrideScore !== null && <span className="block text-xs text-muted">{t('gb.proposed')}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {book.columns.length === 0 && (
            <p className="border-t border-line px-4 py-6 text-center text-sm text-muted">
              {t('gb.empty')}
            </p>
          )}
        </div>
      )}
    </>
  );
}

function NewColumn(props: {
  courseSubjectId: string;
  periodId: string;
  categories: { id: string; code: string; name: string }[];
  today: string;
  onCreated: () => void;
}) {
  const { t, errorText } = useI18n();
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState(props.categories[0]?.id ?? '');
  const [maxScore, setMaxScore] = useState('10');
  const [date, setDate] = useState(props.today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/course-subjects/${props.courseSubjectId}/grade-items`, {
        periodId: props.periodId,
        categoryId,
        title,
        maxScore: Number(maxScore.replace(',', '.')),
        date,
      });
      props.onCreated();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-5 grid gap-3 rounded-lg bg-white p-5 ring-1 ring-line sm:grid-cols-[1.6fr_1fr_0.6fr_1fr_auto] sm:items-end">
      <Field label={t('gb.newTitle')}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={150} placeholder={t('gb.newPlaceholder')} className={inputClass} />
      </Field>
      <Field label={t('gb.category')}>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
          {props.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('gb.max')}>
        <input value={maxScore} onChange={(e) => setMaxScore(e.target.value)} inputMode="decimal" required className={inputClass} />
      </Field>
      <Field label={t('common.date')}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required className={inputClass} />
      </Field>
      <Button type="submit" busy={busy} disabled={!title}>
        {busy ? t('common.creating') : t('common.create')}
      </Button>
      {error && <p role="alert" className="text-sm text-absent sm:col-span-5">{error}</p>}
    </form>
  );
}
