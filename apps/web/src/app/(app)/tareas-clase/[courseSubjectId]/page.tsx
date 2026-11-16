'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Button, Empty, ErrorNote, Field, inputClass, Loading, Notice, PageHeader, panelClass } from '@/components/ui';
import { api, openFile, uploadFile } from '@/lib/api';
import { formatDate, formatGrade, todayIn, zonedIso } from '@/lib/format';
import { type MessageKey, useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import { draftsReady, draftsTotal, QuestionEditor, type QuestionDraft, toPayload } from '@/components/tasks/question-editor';
import { QuestionGrading } from '@/components/tasks/question-grading';
import type { Answer, Course, Question } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { useCurrentYear } from '@/lib/use-current-year';

interface TeacherAssignment {
  id: string;
  title: string;
  instructions: string;
  type: string;
  period: { id: string; name: string };
  category: { code: string; name: string } | null;
  maxScore: number | null;
  gradable: boolean;
  dueAt: string;
  allowLate: boolean;
  publishedAt: string | null;
  attachments: { id: string; title: string; url: string | null; file: { id: string; fileName: string } | null }[];
  questions: Question[];
  submitted: number;
  graded: number;
}

interface SubmissionRow {
  enrollmentId: string;
  student: string;
  submission: {
    id: string;
    status: 'SUBMITTED' | 'RETURNED' | 'GRADED' | 'DRAFT';
    textAnswer: string | null;
    submittedAt: string | null;
    isLate: boolean;
    feedback: string | null;
    score: number | null;
    files: { id: string; fileName: string; questionId: string | null }[];
    answers: Answer[];
  } | null;
}

const TYPES = ['HOMEWORK', 'LESSON', 'PROJECT', 'EXAM', 'OTHER'] as const;

export default function TeacherTasksPage() {
  const { courseSubjectId } = useParams<{ courseSubjectId: string }>();
  const { t } = useI18n();
  const courses = useApi<Course[]>('/courses');
  const tasks = useApi<TeacherAssignment[]>(`/course-subjects/${courseSubjectId}/assignments`);
  const [creating, setCreating] = useState(false);

  const course = courses.data?.find((c) => c.subjects.some((s) => s.courseSubjectId === courseSubjectId));
  const subject = course?.subjects.find((s) => s.courseSubjectId === courseSubjectId);

  return (
    <>
      <PageHeader
        title={subject ? t('tt.title', { subject: subject.subject.name }) : t('nav.tasks')}
        subtitle={course ? t('tt.subtitle', { course: course.name }) : undefined}
        actions={
          <Button variant={creating ? 'quiet' : 'primary'} onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
            {creating ? t('common.cancel') : t('tt.new')}
          </Button>
        }
      />
      {creating && (
        <NewTask
          courseSubjectId={courseSubjectId}
          onCreated={() => {
            setCreating(false);
            void tasks.reload();
          }}
        />
      )}
      {tasks.loading && !tasks.data && <Loading />}
      {tasks.error && <ErrorNote error={tasks.error} onRetry={tasks.reload} />}
      {tasks.data && tasks.data.length === 0 && !creating && <Empty title={t('tt.empty')} />}
      {tasks.data && tasks.data.length > 0 && (
        <ul className="space-y-3">
          {tasks.data.map((task) => (
            <TaskCard key={task.id} task={task} onChanged={tasks.reload} />
          ))}
        </ul>
      )}
    </>
  );
}

function NewTask({ courseSubjectId, onCreated }: { courseSubjectId: string; onCreated: () => void }) {
  const me = useMe();
  const { t, errorText } = useI18n();
  const { year } = useCurrentYear();
  const timezone = me.user.institution.timezone;
  const [form, setForm] = useState({
    title: '',
    instructions: '',
    type: 'HOMEWORK',
    periodId: '',
    graded: true,
    categoryId: '',
    maxScore: '10',
    dueAt: `${todayIn(timezone)}T23:59`,
    allowLate: false,
    linkTitle: '',
    linkUrl: '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [questions, setQuestions] = useState<QuestionDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openPeriods = year?.periods.filter((p) => !p.isClosed) ?? [];
  const periodId = form.periodId || openPeriods[0]?.id || '';
  const categoryId = form.categoryId || year?.gradeCategories[0]?.id || '';
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const attachments: { title: string; url?: string; fileId?: string }[] = [];
      if (form.linkUrl.trim()) attachments.push({ title: form.linkTitle.trim() || form.linkUrl.trim(), url: form.linkUrl.trim() });
      if (file) {
        const uploaded = await uploadFile(file);
        attachments.push({ title: uploaded.fileName, fileId: uploaded.id });
      }
      await api('POST', `/course-subjects/${courseSubjectId}/assignments`, {
        periodId,
        title: form.title,
        instructions: form.instructions,
        type: form.type,
        dueAt: zonedIso(form.dueAt, timezone),
        allowLate: form.allowLate,
        // Con preguntas, el puntaje máximo es la suma de sus puntos (lo calcula la API).
        ...(form.graded ? { categoryId, ...(questions.length === 0 ? { maxScore: Number(form.maxScore.replace(',', '.')) } : {}) } : {}),
        questions: questions.length > 0 ? toPayload(questions) : undefined,
        attachments: attachments.length > 0 ? attachments : undefined,
      });
      onCreated();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${panelClass} mb-8 grid gap-4 sm:grid-cols-2`}>
      <Field label={t('tt.fieldTitle')}>
        <input required maxLength={150} value={form.title} onChange={set('title')} className={inputClass} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('tt.type')}>
          <select value={form.type} onChange={set('type')} className={inputClass}>
            {TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`type.${type}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('common.period')}>
          <select value={periodId} onChange={set('periodId')} className={inputClass}>
            {openPeriods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label={t('tt.instructions')}>
          <textarea required rows={4} value={form.instructions} onChange={set('instructions')} className={inputClass} />
        </Field>
      </div>
      <Field label={t('tt.dueAt')}>
        <input type="datetime-local" required value={form.dueAt} onChange={set('dueAt')} className={inputClass} />
      </Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <input type="checkbox" checked={form.allowLate} onChange={(e) => setForm((f) => ({ ...f, allowLate: e.target.checked }))} className="size-4 accent-[var(--color-navy)]" />
        {t('tt.allowLate')}
      </label>
      <fieldset className="grid gap-4 rounded-md bg-board/60 p-4 sm:col-span-2 sm:grid-cols-3">
        <legend className="sr-only">{t('tt.graded')}</legend>
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" checked={form.graded} onChange={() => setForm((f) => ({ ...f, graded: true }))} className="accent-[var(--color-navy)]" />
            {t('tt.graded')}
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={!form.graded} onChange={() => setForm((f) => ({ ...f, graded: false }))} className="accent-[var(--color-navy)]" />
            {t('tt.notGraded')}
          </label>
        </div>
        {form.graded && (
          <>
            <Field label={t('gb.category')}>
              <select value={categoryId} onChange={set('categoryId')} className={inputClass}>
                {year?.gradeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('tt.maxScore')}>
              {questions.length > 0 ? (
                <p className={`${inputClass} figures flex items-center font-bold text-gold`}>{draftsTotal(questions)}</p>
              ) : (
                <input inputMode="decimal" required value={form.maxScore} onChange={set('maxScore')} className={inputClass} />
              )}
            </Field>
          </>
        )}
      </fieldset>
      <QuestionEditor value={questions} onChange={setQuestions} />
      <Field label={t('tt.link')}>
        <input type="url" value={form.linkUrl} onChange={set('linkUrl')} placeholder="https://" className={inputClass} />
      </Field>
      <Field label={t('tt.linkTitle')}>
        <input value={form.linkTitle} onChange={set('linkTitle')} className={inputClass} />
      </Field>
      <div className="sm:col-span-2">
        <Field label={t('tt.file')}>
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-board file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-ink"
          />
        </Field>
      </div>
      {error && <p role="alert" className="text-sm text-absent sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <Button type="submit" busy={busy} disabled={!periodId || !draftsReady(questions)}>
          {busy ? t('common.saving') : t('tt.createDraft')}
        </Button>
      </div>
    </form>
  );
}

function TaskCard({ task, onChanged }: { task: TeacherAssignment; onChanged: () => void }) {
  const me = useMe();
  const { t, errorText } = useI18n();
  const { locale, timezone } = me.user.institution;
  const [busy, setBusy] = useState<'publish' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);

  async function act(kind: 'publish' | 'delete') {
    setBusy(kind);
    setError(null);
    try {
      if (kind === 'publish') await api('POST', `/assignments/${task.id}/publish`);
      else await api('DELETE', `/assignments/${task.id}`);
      onChanged();
    } catch (e) {
      setError(errorText(e));
      setBusy(null);
    }
  }

  return (
    <li className="rounded-[24px] bg-surface ring-1 ring-line">
      <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <p className="font-medium text-ink">
            {task.title}
            <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${task.publishedAt ? 'bg-present/10 text-present' : 'bg-gold/25 text-ink'}`}>
              {task.publishedAt ? t('tt.published') : t('tt.draft')}
            </span>
          </p>
          <p className="text-sm text-muted">
            {t(`type.${task.type}` as MessageKey)} · {task.period.name}
            {task.gradable && task.category ? ` · ${task.category.name} · ${t('gb.outOf', { n: task.maxScore ?? 0 })}` : ` · ${t('tt.notGraded')}`}
          </p>
          <p className="text-sm text-muted">
            {t('ft.dueOn', { date: formatDate(task.dueAt, locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: timezone }) })}
          </p>
          {task.questions.length > 0 && <p className="text-sm font-bold text-sky">{t('q.count', { n: task.questions.length })}</p>}
          {task.publishedAt && <p className="mt-1 text-sm">{t('tt.counts', { submitted: task.submitted, graded: task.graded })}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!task.publishedAt && (
            <>
              <Button onClick={() => void act('publish')} busy={busy === 'publish'} disabled={busy !== null}>
                {busy === 'publish' ? t('tt.publishing') : t('tt.publish')}
              </Button>
              <Button variant="quiet" onClick={() => void act('delete')} busy={busy === 'delete'} disabled={busy !== null}>
                {t('tt.delete')}
              </Button>
            </>
          )}
          {task.publishedAt && (
            <Button variant="quiet" onClick={() => setReviewing((v) => !v)} aria-expanded={reviewing}>
              {reviewing ? t('tt.hide') : t('tt.review')}
            </Button>
          )}
        </div>
        {error && <p role="alert" className="w-full text-sm text-absent">{error}</p>}
      </div>
      {reviewing && <Submissions task={task} onGraded={onChanged} />}
    </li>
  );
}

function Submissions({ task, onGraded }: { task: TeacherAssignment; onGraded: () => void }) {
  const { t } = useI18n();
  const list = useApi<{ rows: SubmissionRow[] }>(`/assignments/${task.id}/submissions`);
  if (list.loading && !list.data) return <Loading />;
  if (list.error) return <ErrorNote error={list.error} onRetry={list.reload} />;
  return (
    <ul className="divide-y divide-line border-t border-line">
      {list.data?.rows.map((row) => (
        <SubmissionItem
          key={row.enrollmentId}
          row={row}
          task={task}
          onChanged={() => {
            void list.reload();
            onGraded();
          }}
        />
      ))}
      {list.data?.rows.length === 0 && <li className="px-5 py-4 text-sm text-muted">{t('common.noStudents')}</li>}
    </ul>
  );
}

function SubmissionItem({ row, task, onChanged }: { row: SubmissionRow; task: TeacherAssignment; onChanged: () => void }) {
  const me = useMe();
  const { t, errorText } = useI18n();
  const locale = me.user.institution.locale;
  const sub = row.submission;
  const [score, setScore] = useState(sub?.score != null ? String(sub.score) : '');
  const [feedback, setFeedback] = useState(sub?.feedback ?? '');
  const [busy, setBusy] = useState<'grade' | 'return' | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  async function grade() {
    if (!sub) return;
    setBusy('grade');
    setMessage(null);
    try {
      const result = await api<{ periodGrade: { average: number | null } }>('PATCH', `/submissions/${sub.id}/grade`, {
        score: Number(score.replace(',', '.')),
        feedback: feedback || undefined,
      });
      setMessage({ tone: 'ok', text: t('tt.gradedOk', { avg: formatGrade(result.periodGrade.average, locale, me.country.grading.scale.decimals) }) });
      onChanged();
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  async function giveBack() {
    if (!sub) return;
    if (!feedback.trim()) {
      setMessage({ tone: 'error', text: t('tt.returnNeedsFeedback') });
      return;
    }
    setBusy('return');
    setMessage(null);
    try {
      await api('PATCH', `/submissions/${sub.id}/return`, { feedback });
      onChanged();
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-ink">{row.student}</p>
        <p className="text-sm text-muted">
          {sub ? t(`sub.${sub.status}` as MessageKey) : t('tt.noSubmission')}
          {sub?.isLate && ` · ${t('tt.late')}`}
        </p>
      </div>
      {sub && (
        <div className="mt-2 space-y-3">
          {sub.textAnswer && <p className="max-w-prose whitespace-pre-line rounded-md bg-board/60 px-4 py-2 text-sm">{sub.textAnswer}</p>}
          {sub.files.some((f) => f.questionId === null) && (
            <p className="text-sm">
              {t('tt.files')}:{' '}
              {sub.files.filter((f) => f.questionId === null).map((f, i) => (
                <span key={f.id}>
                  {i > 0 && ', '}
                  <button onClick={() => void openFile(f.id)} className="font-semibold text-navy underline underline-offset-2">
                    {f.fileName}
                  </button>
                </span>
              ))}
            </p>
          )}
          {task.questions.length > 0 && task.gradable && (sub.status === 'SUBMITTED' || sub.status === 'GRADED') && (
            <QuestionGrading
              submissionId={sub.id}
              questions={task.questions}
              answers={sub.answers}
              files={sub.files}
              initialFeedback={sub.feedback ?? ''}
              onGraded={onChanged}
            />
          )}
          {task.questions.length === 0 && (sub.status === 'SUBMITTED' || sub.status === 'GRADED') && (
            <div className="flex flex-wrap items-end gap-2">
              {task.gradable && (
                <label className="text-sm">
                  <span className="mb-1 block font-medium text-ink">
                    {t('tt.score')} ({t('gb.outOf', { n: task.maxScore ?? 0 })})
                  </span>
                  <input inputMode="decimal" value={score} onChange={(e) => setScore(e.target.value)} className={`${inputClass} figures w-20 text-center text-base`} />
                </label>
              )}
              <label className="min-w-[14rem] flex-1 text-sm">
                <span className="mb-1 block font-medium text-ink">{t('tt.feedback')}</span>
                <input value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={5000} className={inputClass} />
              </label>
              {task.gradable && (
                <Button onClick={() => void grade()} busy={busy === 'grade'} disabled={busy !== null || score.trim() === ''}>
                  {t('tt.grade')}
                </Button>
              )}
              {sub.status === 'SUBMITTED' && (
                <Button variant="quiet" onClick={() => void giveBack()} busy={busy === 'return'} disabled={busy !== null}>
                  {t('tt.return')}
                </Button>
              )}
            </div>
          )}
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
        </div>
      )}
    </li>
  );
}
