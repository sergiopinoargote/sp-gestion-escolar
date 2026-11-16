'use client';

import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Button, Empty, ErrorNote, Field, inputClass, Loading, Notice, PageHeader } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { formatDate, todayIn } from '@/lib/format';
import { type MessageKey, useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { AttendanceStatus, Course } from '@/lib/types';
import { useApi } from '@/lib/use-api';

interface Sheet {
  course: { id: string; name: string };
  mode: 'DAILY' | 'PER_LESSON';
  taken: boolean;
  lessonSessions: { id: string; hourIndex: number; subject: string; topic: string | null; signedBy: string | null }[];
  rows: { enrollmentId: string; student: string; status: AttendanceStatus | null }[];
}

const CHOICES: AttendanceStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'EARLY_EXIT'];
const STATUS_COLOR: Record<AttendanceStatus, string> = {
  PRESENT: 'var(--color-present)',
  ABSENT: 'var(--color-absent)',
  LATE: 'var(--color-late)',
  EARLY_EXIT: 'var(--color-early)',
  JUSTIFIED: 'var(--color-justified)',
};

export default function AttendancePage() {
  const { courseId } = useParams<{ courseId: string }>();
  const me = useMe();
  const { t } = useI18n();
  const { locale, timezone } = me.user.institution;
  const today = todayIn(timezone);
  const [date, setDate] = useState(today);
  const [sessionId, setSessionId] = useState<string | null>(null);

  const sheetPath = `/courses/${courseId}/attendance?date=${date}${sessionId ? `&lessonSessionId=${sessionId}` : ''}`;
  const sheet = useApi<Sheet>(sheetPath);
  const course = useApi<Course>(`/courses/${courseId}`);
  const perLesson = sheet.data?.mode === 'PER_LESSON';

  return (
    <>
      <PageHeader
        title={sheet.data ? t('att.title', { course: sheet.data.course.name }) : t('att.titleShort')}
        subtitle={perLesson ? t('att.perLesson') : t('att.daily')}
        actions={
          <Field label={t('common.date')}>
            <input
              type="date"
              value={date}
              max={today}
              onChange={(e) => {
                setDate(e.target.value || today);
                setSessionId(null);
              }}
              className={inputClass}
            />
          </Field>
        }
      />
      {sheet.loading && !sheet.data && <Loading />}
      {sheet.error && <ErrorNote error={sheet.error} onRetry={sheet.reload} />}
      {sheet.data && perLesson && (
        <LessonPicker
          sheet={sheet.data}
          course={course.data}
          date={date}
          selected={sessionId}
          onSelect={setSessionId}
          onSigned={(id) => {
            setSessionId(id);
            void sheet.reload();
          }}
        />
      )}
      {sheet.data && (!perLesson || sessionId) && (
        <AttendanceSheet
          key={sheetPath}
          sheet={sheet.data}
          courseId={courseId}
          date={date}
          sessionId={sessionId}
          dateLabel={formatDate(date, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
          onSaved={sheet.reload}
        />
      )}
    </>
  );
}

function LessonPicker(props: {
  sheet: Sheet;
  course: Course | null;
  date: string;
  selected: string | null;
  onSelect: (id: string) => void;
  onSigned: (id: string) => void;
}) {
  const me = useMe();
  const { t, errorText } = useI18n();
  const mySubjects = props.course?.subjects.filter((s) => s.teacher.id === me.user.id) ?? [];
  const [subjectId, setSubjectId] = useState('');
  const [hour, setHour] = useState(1);
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!subjectId && mySubjects[0]) setSubjectId(mySubjects[0].courseSubjectId);
  }, [mySubjects, subjectId]);

  async function sign(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await api<{ id: string }>('POST', `/course-subjects/${subjectId}/lesson-sessions`, {
        date: props.date,
        hourIndex: hour,
        topic: topic || undefined,
      });
      setTopic('');
      props.onSigned(session.id);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? t('att.alreadySigned', { n: hour }) : errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-8 grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div>
        <h2 className="mb-3 font-serif text-xl font-semibold text-ink">{t('att.signed')}</h2>
        {props.sheet.lessonSessions.length === 0 ? (
          <p className="text-sm text-muted">{t('att.noSigned')}</p>
        ) : (
          <ul className="space-y-2">
            {props.sheet.lessonSessions.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => props.onSelect(s.id)}
                  aria-pressed={props.selected === s.id}
                  className={`flex w-full items-baseline gap-4 rounded-md px-4 py-3 text-left ring-1 transition-colors ${
                    props.selected === s.id ? 'bg-navy text-night ring-navy' : 'bg-surface ring-line hover:ring-navy-soft'
                  }`}
                >
                  <span className="figures text-2xl font-semibold">{t('att.hourShort', { n: s.hourIndex })}</span>
                  <span>
                    <span className="block font-medium">{s.subject}</span>
                    <span className={`block text-sm ${props.selected === s.id ? 'text-night/75' : 'text-muted'}`}>
                      {s.topic ?? t('att.noTopic')} · {t('att.signedBy', { name: s.signedBy ?? '' })}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {mySubjects.length > 0 && (
        <form onSubmit={sign} className="space-y-3 rounded-[24px] bg-surface p-5 ring-1 ring-line">
          <h2 className="font-serif text-lg font-semibold text-ink">{t('att.signTitle')}</h2>
          <Field label={t('common.subject')}>
            <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className={inputClass}>
              {mySubjects.map((s) => (
                <option key={s.courseSubjectId} value={s.courseSubjectId}>
                  {s.subject.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('att.hour')}>
            <select value={hour} onChange={(e) => setHour(Number(e.target.value))} className={inputClass}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((h) => (
                <option key={h} value={h}>
                  {t('att.hourN', { n: h })}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('att.topic')}>
            <input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={500} className={inputClass} />
          </Field>
          {error && <p role="alert" className="text-sm text-absent">{error}</p>}
          <Button type="submit" busy={busy} disabled={!subjectId} className="w-full">
            {busy ? t('att.signing') : t('att.sign')}
          </Button>
        </form>
      )}
    </div>
  );
}

function AttendanceSheet(props: {
  sheet: Sheet;
  courseId: string;
  date: string;
  sessionId: string | null;
  dateLabel: string;
  onSaved: () => void;
}) {
  const { t, errorText } = useI18n();
  const initial = useMemo(
    () => Object.fromEntries(props.sheet.rows.map((r) => [r.enrollmentId, r.status ?? 'PRESENT'])) as Record<string, AttendanceStatus>,
    [props.sheet.rows],
  );
  const [statuses, setStatuses] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const counts = [...CHOICES, 'JUSTIFIED' as const].map((s) => [s, Object.values(statuses).filter((v) => v === s).length] as const);

  if (props.sheet.rows.length === 0) return <Empty title={t('common.noStudents')} />;

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const records = Object.entries(statuses)
        .filter(([, status]) => status !== 'PRESENT')
        .map(([enrollmentId, status]) => ({ enrollmentId, status }));
      await api('PUT', '/attendance/bulk', {
        courseId: props.courseId,
        date: props.date,
        lessonSessionId: props.sessionId ?? undefined,
        records,
      });
      setMessage({ tone: 'ok', text: t('att.saved', { date: props.dateLabel }) });
      props.onSaved();
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={t('att.listLabel')}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {props.sheet.taken ? t('att.taken') : t('att.notTaken')}{' '}
          {counts
            .filter(([, n]) => n > 0)
            .map(([s, n]) => `${n} ${t(`status.${s}` as MessageKey).toLowerCase()}`)
            .join(', ')}
        </p>
        <Button onClick={() => void save()} busy={busy}>
          {busy ? t('common.saving') : t('att.save')}
        </Button>
      </div>
      {message && (
        <div className="mb-3">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
      <ol className="divide-y divide-line overflow-hidden rounded-[24px] bg-surface ring-1 ring-line">
        {props.sheet.rows.map((row, index) => {
          const current = statuses[row.enrollmentId];
          return (
            <li key={row.enrollmentId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
              <span className="flex items-baseline gap-3">
                <span className="figures w-6 text-right text-sm text-muted">{index + 1}</span>
                <span className="font-medium text-ink">{row.student}</span>
              </span>
              {current === 'JUSTIFIED' ? (
                <span className="text-sm font-medium" style={{ color: STATUS_COLOR.JUSTIFIED }}>
                  {t('att.justified')}
                </span>
              ) : (
                <div role="radiogroup" aria-label={t('att.of', { name: row.student })} className="flex gap-1">
                  {CHOICES.map((choice) => {
                    const active = current === choice;
                    return (
                      <button
                        key={choice}
                        role="radio"
                        aria-checked={active}
                        title={t(`status.${choice}` as MessageKey)}
                        onClick={() => setStatuses((s) => ({ ...s, [row.enrollmentId]: choice }))}
                        className="min-h-11 min-w-12 rounded-xl px-3 py-2 text-sm font-extrabold transition-colors"
                        style={
                          active
                            ? { background: STATUS_COLOR[choice], color: 'var(--color-night)', boxShadow: `0 0 0 1px ${STATUS_COLOR[choice]}` }
                            : { color: 'var(--color-muted)', boxShadow: '0 0 0 1px var(--color-line)' }
                        }
                      >
                        <span aria-hidden>{t(`short.${choice}` as MessageKey)}</span>
                        <span className="sr-only">{t(`status.${choice}` as MessageKey)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-muted">{t('att.legend')}</p>
    </section>
  );
}
