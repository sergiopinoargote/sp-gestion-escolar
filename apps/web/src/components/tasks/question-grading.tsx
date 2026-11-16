'use client';

import { useState } from 'react';
import { Button, inputClass, Notice } from '@/components/ui';
import { api, openFile } from '@/lib/api';
import { formatGrade } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { Answer, Question } from '@/lib/types';
import { BookLink } from './question-answer';

const isAuto = (q: Question) => q.kind === 'MULTIPLE_CHOICE' || q.kind === 'TRUE_FALSE';

/** Corrección pregunta por pregunta: las automáticas llegan puntuadas (editables); escritas y archivos los puntúa el docente. */
export function QuestionGrading({
  submissionId,
  questions,
  answers,
  files,
  initialFeedback,
  onGraded,
}: {
  submissionId: string;
  questions: Question[];
  answers: Answer[];
  files: { id: string; fileName: string; questionId: string | null }[];
  initialFeedback: string;
  onGraded: () => void;
}) {
  const { t, errorText } = useI18n();
  const me = useMe();
  const locale = me.user.institution.locale;
  const answerOf = (q: Question) => answers.find((a) => a.questionId === q.id);
  const [points, setPoints] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      questions.map((q) => {
        const a = answerOf(q);
        const value = a?.teacherPoints ?? a?.autoPoints;
        return [q.id, value == null ? '' : String(value)];
      }),
    ),
  );
  const [comments, setComments] = useState<Record<string, string>>(() =>
    Object.fromEntries(questions.map((q) => [q.id, answerOf(q)?.comment ?? ''])),
  );
  const [feedback, setFeedback] = useState(initialFeedback);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const num = (text: string) => Number(text.replace(',', '.'));
  const total = Math.round(questions.reduce((sum, q) => sum + (num(points[q.id] || '0') || 0), 0) * 100) / 100;
  const max = questions.reduce((sum, q) => sum + q.points, 0);
  const ready = questions.every((q) => isAuto(q) || points[q.id].trim() !== '');

  const shown = (q: Question, a: Answer | undefined) => {
    if (!a?.answer) return t('q.noAnswer');
    if (q.kind === 'TEXT') return a.answer.text || t('q.noAnswer');
    if (q.kind === 'MULTIPLE_CHOICE') return q.options?.[a.answer.choice ?? -1] ?? t('q.noAnswer');
    if (q.kind === 'TRUE_FALSE') return a.answer.value === undefined ? t('q.noAnswer') : a.answer.value ? t('q.true') : t('q.false');
    return '';
  };

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const questionScores = questions
        .filter((q) => points[q.id].trim() !== '' && (!isAuto(q) || num(points[q.id]) !== (answerOf(q)?.autoPoints ?? 0)))
        .map((q) => ({ questionId: q.id, points: num(points[q.id]), comment: comments[q.id].trim() || undefined }));
      // Las automáticas con comentario también se envían, para guardar el comentario.
      for (const q of questions.filter(isAuto)) {
        if (comments[q.id].trim() && !questionScores.some((s) => s.questionId === q.id)) {
          questionScores.push({ questionId: q.id, points: num(points[q.id] || '0'), comment: comments[q.id].trim() });
        }
      }
      const result = await api<{ periodGrade: { average: number | null } }>('PATCH', `/submissions/${submissionId}/grade`, {
        questionScores,
        feedback: feedback.trim() || undefined,
      });
      setMessage({ tone: 'ok', text: t('tt.gradedOk', { avg: formatGrade(result.periodGrade.average, locale, me.country.grading.scale.decimals) }) });
      onGraded();
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <ol className="space-y-3">
        {questions.map((q, index) => {
          const a = answerOf(q);
          const correct = isAuto(q) && a?.autoPoints === q.points;
          return (
            <li key={q.id} className="space-y-2 rounded-[20px] bg-[#0b1629] p-4 ring-1 ring-line">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-bold text-gold">{t('q.number', { n: index + 1 })}</span>
                {isAuto(q) && <span className={`text-xs font-bold ${correct ? 'text-present' : 'text-absent'}`}>{t('q.auto')} · {correct ? t('q.right') : t('q.wrong')}</span>}
              </div>
              <p className="text-sm text-muted">{q.prompt}</p>
              <BookLink question={q} />
              {q.kind !== 'FILE' && <p className="whitespace-pre-line rounded-xl bg-surface px-4 py-2 text-sm text-ink">{shown(q, a)}</p>}
              {q.kind === 'FILE' && (
                <p className="text-sm">
                  {files.filter((f) => f.questionId === q.id).length === 0 && t('q.noAnswer')}
                  {files
                    .filter((f) => f.questionId === q.id)
                    .map((f, i) => (
                      <span key={f.id}>
                        {i > 0 && ', '}
                        <button type="button" onClick={() => void openFile(f.id)} className="font-semibold text-sky underline underline-offset-2">
                          {f.fileName}
                        </button>
                      </span>
                    ))}
                </p>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-sm">
                  <span className="mb-1 block font-bold text-ink">{t('q.points')} (/{formatGrade(q.points, locale, 0)})</span>
                  <input
                    inputMode="decimal"
                    value={points[q.id]}
                    onChange={(e) => setPoints((p) => ({ ...p, [q.id]: e.target.value }))}
                    className={`${inputClass} figures w-20 text-center`}
                  />
                </label>
                <label className="min-w-[12rem] flex-1 text-sm">
                  <span className="mb-1 block font-bold text-ink">{t('q.comment')}</span>
                  <input value={comments[q.id]} maxLength={2000} onChange={(e) => setComments((c) => ({ ...c, [q.id]: e.target.value }))} className={inputClass} />
                </label>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[14rem] flex-1 text-sm">
          <span className="mb-1 block font-bold text-ink">{t('tt.feedback')}</span>
          <input value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={5000} className={inputClass} />
        </label>
        <span className="figures pb-2 font-serif text-2xl font-black text-ink">
          {formatGrade(total, locale, 0)}
          <span className="text-base text-muted">/{formatGrade(max, locale, 0)}</span>
        </span>
        <Button onClick={() => void save()} busy={busy} disabled={busy || !ready}>
          {t('tt.grade')}
        </Button>
      </div>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </div>
  );
}
