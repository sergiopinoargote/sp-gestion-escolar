'use client';

import { useState } from 'react';
import type { StudentAssignment } from '@/components/family/types';
import { QuestionAnswer } from '@/components/tasks/question-answer';
import { useStudentPicker } from '@/components/student-picker';
import { Button, Empty, ErrorNote, inputClass, Loading, PageHeader, Tabs } from '@/components/ui';
import { api, openFile, uploadFile } from '@/lib/api';
import { formatDate, formatGrade } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import { useApi } from '@/lib/use-api';

type Filter = 'pending' | 'submitted' | 'graded';

export default function TasksPage() {
  const { t } = useI18n();
  const { student, picker, empty } = useStudentPicker();
  const [filter, setFilter] = useState<Filter>('pending');
  const tasks = useApi<StudentAssignment[]>(student ? `/students/${student.studentId}/assignments?status=${filter}` : null);

  return (
    <>
      <PageHeader title={t('nav.tasks')} subtitle={student?.isSelf ? t('ft.subtitleSelf') : t('ft.subtitle')} />
      {empty}
      {picker}
      {student && (
        <>
          <Tabs
            label={t('ft.state')}
            value={filter}
            onChange={setFilter}
            options={(['pending', 'submitted', 'graded'] as const).map((f) => ({ value: f, label: t(`ft.${f}`) }))}
          />
          {tasks.loading && <Loading />}
          {tasks.error && <ErrorNote error={tasks.error} onRetry={tasks.reload} />}
          {tasks.data && tasks.data.length === 0 && <Empty title={filter === 'pending' ? t('ft.emptyPending') : t('ft.empty')} />}
          {tasks.data && tasks.data.length > 0 && (
            <ul className="space-y-3">
              {tasks.data.map((task) => (
                <TaskItem key={task.id} task={task} canSubmit={student.isSelf} onChanged={tasks.reload} />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

function TaskItem({ task, canSubmit, onChanged }: { task: StudentAssignment; canSubmit: boolean; onChanged: () => void }) {
  const me = useMe();
  const { t, errorText } = useI18n();
  const { locale, timezone } = me.user.institution;
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closedForLate = task.overdue && !task.allowLate;
  const when = (iso: string, withTime = false) =>
    formatDate(iso, locale, { day: 'numeric', month: 'long', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}), timeZone: timezone });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const uploaded = [];
      for (const file of files) uploaded.push(await uploadFile(file));
      await api('PUT', `/assignments/${task.id}/submission`, {
        textAnswer: answer || undefined,
        fileIds: uploaded.length > 0 ? uploaded.map((f) => f.id) : undefined,
        submit: true,
      });
      onChanged();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <li className="rounded-[24px] bg-surface ring-1 ring-line">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full flex-wrap items-baseline justify-between gap-3 px-5 py-4 text-left">
        <span>
          <span className="block font-medium text-ink">{task.title}</span>
          <span className="text-sm text-muted">
            {task.subject} · {task.teacher}
          </span>
        </span>
        <span className="text-sm">
          {task.state === 'graded' && task.submission?.score != null && task.maxScore !== null ? (
            <span className="figures text-xl font-semibold text-ink">
              {formatGrade(task.submission.score, locale, 0)}
              <span className="text-sm text-muted">/{formatGrade(task.maxScore, locale, 0)}</span>
            </span>
          ) : (
            <span className={task.overdue ? 'font-semibold text-absent' : 'text-muted'}>
              {task.overdue ? t('ft.overdueOn', { date: when(task.dueAt, true) }) : t('ft.dueOn', { date: when(task.dueAt, true) })}
            </span>
          )}
        </span>
      </button>
      {open && (
        <div className="space-y-4 border-t border-line px-5 py-4">
          <p className="max-w-prose whitespace-pre-line">{task.instructions}</p>
          {task.attachments.length > 0 && (
            <ul className="space-y-1 text-sm">
              {task.attachments.map((a) => (
                <li key={a.id}>
                  {a.url ? (
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-navy underline underline-offset-2">
                      {a.title}
                    </a>
                  ) : (
                    <button onClick={() => a.file && void openFile(a.file.id)} className="font-semibold text-navy underline underline-offset-2">
                      {a.title}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {task.submission?.feedback && (
            <blockquote className="border-l-4 border-gold-muted bg-board/60 px-4 py-2 text-sm">
              <span className="block font-medium text-ink">{t('ft.teacherComment')}</span>
              {task.submission.feedback}
            </blockquote>
          )}
          {task.state === 'submitted' && task.submission?.submittedAt && (
            <p className="text-sm text-muted">
              {task.submission.isLate ? t('ft.waitingLate', { date: when(task.submission.submittedAt) }) : t('ft.waiting', { date: when(task.submission.submittedAt) })}
            </p>
          )}
          {task.questions.length > 0 && canSubmit && !(task.state === 'pending' && closedForLate) && (
            <QuestionAnswer taskId={task.id} canSubmit={task.state === 'pending'} onChanged={onChanged} />
          )}
          {task.questions.length > 0 && !canSubmit && <p className="text-sm font-bold text-sky">{t('q.count', { n: task.questions.length })}</p>}
          {task.questions.length === 0 && canSubmit && task.state === 'pending' && !closedForLate && (
            <form onSubmit={submit} className="space-y-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-ink" htmlFor={`answer-${task.id}`}>
                  {t('ft.answer')}
                </label>
                <textarea id={`answer-${task.id}`} rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-ink" htmlFor={`files-${task.id}`}>
                  {t('ft.attach')}
                </label>
                <input
                  id={`files-${task.id}`}
                  type="file"
                  multiple
                  accept="application/pdf,image/png,image/jpeg"
                  onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))}
                  className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-board file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-ink"
                />
              </div>
              {error && <p role="alert" className="text-sm text-absent">{error}</p>}
              <Button type="submit" busy={busy} disabled={!answer.trim() && files.length === 0}>
                {busy ? t('ft.submitting') : t('ft.submit')}
              </Button>
            </form>
          )}
          {canSubmit && task.state === 'pending' && closedForLate && <p className="text-sm text-absent">{t('ft.closed')}</p>}
        </div>
      )}
    </li>
  );
}
