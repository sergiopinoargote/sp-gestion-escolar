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
      <div role="tablist" aria-label={t('common.period')} className="mb-6 inline-flex flex-wrap gap-1 rounded-full bg-surface p-1.5 ring-1 ring-line">
        {year.periods.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={periodId === p.id}
            onClick={() => setPeriodId(p.id)}
            className={`min-h-10 rounded-full px-4 py-2 text-sm ${periodId === p.id ? 'bg-ink font-extrabold text-night' : 'font-semibold text-muted hover:text-ink'}`}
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

  // Mapa de calor: cada nota se colorea según su banda en la escala del país.
  const heat = (text: string, maxScore: number) => {
    const score = Number(text.trim().replace(',', '.'));
    if (text.trim() === '' || Number.isNaN(score)) return 'bg-white/5 text-ink';
    const value = (score / maxScore) * book.scale.max;
    if (value >= book.scale.max * 0.9) return 'bg-sky text-night';
    if (value >= book.scale.passing) return 'bg-deep text-ink';
    return 'bg-absent text-night';
  };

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
        <div className="overflow-x-auto rounded-[28px] bg-surface p-2 ring-1 ring-line">
          <table className="w-full border-separate border-spacing-1.5 text-sm">
            <caption className="sr-only">{t('gb.caption', { period: book.period.name })}</caption>
            <thead>
              <tr className="align-bottom">
                <th scope="col" className="sticky left-0 z-10 bg-surface px-4 py-3 text-left font-semibold text-muted">
                  {t('common.student')}
                </th>
                {book.columns.map((c) => (
                  <th key={c.id} scope="col" className="min-w-[7rem] px-2 py-3 text-center font-bold">
                    <span className="block text-[11px] font-extrabold tracking-wide text-sky">{c.category}</span>
                    <span className="mt-1 block text-ink">{c.title}</span>
                    <span className="block text-xs font-normal text-muted">
                      {t('gb.outOf', { n: c.maxScore })}
                    </span>
                  </th>
                ))}
                <th scope="col" className="min-w-[16rem] px-4 py-3 text-left font-bold text-ink">
                  {t('gb.average')}
                </th>
              </tr>
            </thead>
            <tbody>
              {book.rows.map((row) => {
                const average = row.result.overrideScore ?? row.result.average;
                const failing = average !== null && average < book.scale.passing;
                return (
                  <tr key={row.enrollmentId}>
                    <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-2 text-left text-[15px] font-extrabold whitespace-nowrap text-ink">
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
                        <td key={c.id} className="p-0 text-center">
                          <input
                            inputMode="decimal"
                            aria-label={`${c.title}, ${row.student}`}
                            readOnly={readOnly}
                            value={shown(c.id, row.enrollmentId, value)}
                            onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                            className={`figures h-14 w-full min-w-24 rounded-2xl border-[3px] px-2 text-center text-2xl font-bold focus:outline-none ${heat(
                              shown(c.id, row.enrollmentId, value),
                              c.maxScore,
                            )} ${key in draft ? 'border-gold' : 'border-transparent focus:border-sky'}`}
                          />
                        </td>
                      );
                    })}
                    <td className="px-4 py-2 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <span className={`figures min-w-[4.5rem] text-3xl font-black ${failing ? 'text-absent' : 'text-ink'}`}>
                          {formatGrade(average, locale, book.scale.decimals)}
                        </span>
                        <span
                          role="img"
                          aria-label={`${formatGrade(average, locale, book.scale.decimals)} / ${book.scale.max}`}
                          className="relative h-2.5 min-w-24 flex-1 rounded-full bg-white/10"
                        >
                          <span
                            className={`absolute inset-y-0 left-0 rounded-full ${failing ? 'bg-absent' : average !== null && average >= book.scale.max * 0.9 ? 'bg-sky' : 'bg-gold'}`}
                            style={{ width: `${average === null ? 0 : (average / book.scale.max) * 100}%` }}
                          />
                          <span
                            aria-hidden
                            className="absolute -top-1.5 h-5.5 w-0.5 bg-ink/60"
                            style={{ left: `${(book.scale.passing / book.scale.max) * 100}%` }}
                          />
                        </span>
                        {row.result.qualitativeCode && <span className="min-w-12 text-xs font-extrabold text-muted">{row.result.qualitativeCode}</span>}
                      </div>
                      {row.result.isPartial && <span className="block text-xs text-muted">{t('gb.partial')}</span>}
                      {row.result.overrideScore !== null && <span className="block text-xs text-muted">{t('gb.proposed')}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {book.columns.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-muted">
              {t('gb.empty')}
            </p>
          )}
        </div>
      )}
      {book.rows.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-4 rounded-md bg-sky" />
            {t('gb.legendHigh', { n: formatGrade(book.scale.max * 0.9, locale, 0) })}
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-4 rounded-md bg-deep" />
            {t('gb.legendMid', { from: formatGrade(book.scale.passing, locale, 0), to: formatGrade(book.scale.max * 0.9, locale, 0) })}
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-4 rounded-md bg-absent" />
            {t('gb.legendLow', { n: formatGrade(book.scale.passing, locale, 0) })}
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-4 w-0.5 bg-ink/60" />
            {t('gb.legendPass', { n: formatGrade(book.scale.passing, locale, 0) })}
          </li>
        </ul>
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
    <form onSubmit={submit} className="mb-5 grid gap-3 rounded-[24px] bg-surface p-5 ring-1 ring-line sm:grid-cols-[1.6fr_1fr_0.6fr_1fr_auto] sm:items-end">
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
