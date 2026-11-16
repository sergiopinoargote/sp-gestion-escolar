'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, ErrorNote, inputClass, Loading, Notice } from '@/components/ui';
import { api, openFile, uploadFile } from '@/lib/api';
import { formatGrade } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { Answer, Question } from '@/lib/types';
import { useApi } from '@/lib/use-api';

interface AssignmentDetail {
  id: string;
  questions: Question[];
  submission: {
    status: 'DRAFT' | 'SUBMITTED' | 'RETURNED' | 'GRADED';
    answers: Answer[];
    files: { id: string; fileName: string; questionId: string | null }[];
  } | null;
}

type Local = { text?: string; choice?: number; value?: boolean; files?: File[] };

/** Enlace a las páginas del libro que acompaña a la pregunta. */
export function BookLink({ question }: { question: Question }) {
  const { t } = useI18n();
  if (!question.resource) return null;
  const page = question.pageFrom ?? 1;
  return (
    <Link href={`/biblioteca/${question.resource.id}?pagina=${page}`} className="inline-flex items-center gap-1 text-sm font-bold text-sky hover:text-ink">
      {question.resource.title} · {t('lib.seePage', { n: page })}
    </Link>
  );
}

/**
 * Tarea en línea para el estudiante: responde, guarda borrador y entrega.
 * Para el representante (`canSubmit = false`) y tras entregar, se muestra solo lectura.
 */
export function QuestionAnswer({ taskId, canSubmit, onChanged }: { taskId: string; canSubmit: boolean; onChanged: () => void }) {
  const { t, errorText } = useI18n();
  const me = useMe();
  const locale = me.user.institution.locale;
  const detail = useApi<AssignmentDetail>(`/assignments/${taskId}`);
  const [local, setLocal] = useState<Record<string, Local>>({});
  const [busy, setBusy] = useState<'draft' | 'submit' | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  if (detail.loading && !detail.data) return <Loading />;
  if (detail.error) return <ErrorNote error={detail.error} onRetry={detail.reload} />;
  if (!detail.data) return null;

  const { questions, submission } = detail.data;
  const status = submission?.status ?? 'DRAFT';
  const editable = canSubmit && (status === 'DRAFT' || status === 'RETURNED');
  const graded = status === 'GRADED';
  const saved = (id: string) => submission?.answers.find((a) => a.questionId === id);
  const current = (id: string): Local => ({ ...(saved(id)?.answer ?? {}), ...local[id] });
  const set = (id: string, change: Local) => setLocal((l) => ({ ...l, [id]: { ...l[id], ...change } }));

  async function send(submit: boolean) {
    if (submit && !window.confirm(t('q.submitConfirm'))) return;
    setBusy(submit ? 'submit' : 'draft');
    setMessage(null);
    try {
      const answers = [];
      for (const q of questions) {
        const value = local[q.id];
        if (!value) continue;
        if (q.kind === 'TEXT' && value.text !== undefined) answers.push({ questionId: q.id, text: value.text });
        if (q.kind === 'MULTIPLE_CHOICE' && value.choice !== undefined) answers.push({ questionId: q.id, choice: value.choice });
        if (q.kind === 'TRUE_FALSE' && value.value !== undefined) answers.push({ questionId: q.id, value: value.value });
        if (q.kind === 'FILE' && value.files?.length) {
          const uploaded = [];
          for (const file of value.files) uploaded.push(await uploadFile(file));
          answers.push({ questionId: q.id, fileIds: uploaded.map((f) => f.id) });
        }
      }
      await api('PUT', `/assignments/${taskId}/submission`, { answers, submit });
      setLocal({});
      await detail.reload();
      if (submit) onChanged();
      else setMessage({ tone: 'ok', text: t('q.saved') });
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <ol className="space-y-3">
        {questions.map((q, index) => {
          const value = current(q.id);
          const answer = saved(q.id);
          const got = answer?.teacherPoints ?? answer?.autoPoints ?? null;
          const files = submission?.files.filter((f) => f.questionId === q.id) ?? [];
          return (
            <li key={q.id} className="space-y-3 rounded-[20px] bg-[#0b1629] p-4 ring-1 ring-line">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-serif text-lg font-bold text-gold">{t('q.number', { n: index + 1 })}</span>
                <span className="figures text-sm text-muted">
                  {graded && got !== null
                    ? t('q.pointsOf', { got: formatGrade(got, locale, 0), max: formatGrade(q.points, locale, 0) })
                    : `${formatGrade(q.points, locale, 0)} ${t('q.points').toLowerCase()}`}
                </span>
              </div>
              <p className="whitespace-pre-line text-ink">{q.prompt}</p>
              <BookLink question={q} />

              {q.kind === 'TEXT' &&
                (editable ? (
                  <textarea
                    aria-label={t('q.writeHere')}
                    placeholder={t('q.writeHere')}
                    rows={4}
                    maxLength={20000}
                    value={value.text ?? ''}
                    onChange={(e) => set(q.id, { text: e.target.value })}
                    className={inputClass}
                  />
                ) : (
                  <p className="whitespace-pre-line rounded-xl bg-surface px-4 py-2 text-sm">{value.text || t('q.noAnswer')}</p>
                ))}

              {q.kind === 'MULTIPLE_CHOICE' && (
                <div role="radiogroup" aria-label={q.prompt} className="grid gap-2 sm:grid-cols-2">
                  {(q.options ?? []).map((option, oi) => {
                    const chosen = value.choice === oi;
                    const isRight = graded && q.correct === oi;
                    return (
                      <button
                        key={oi}
                        type="button"
                        role="radio"
                        aria-checked={chosen}
                        disabled={!editable}
                        onClick={() => set(q.id, { choice: oi })}
                        className={`min-h-11 rounded-2xl px-4 py-2 text-left text-sm font-semibold ring-1 transition-colors disabled:cursor-default ${
                          isRight
                            ? 'bg-present text-night ring-present'
                            : chosen
                              ? graded
                                ? 'bg-absent text-night ring-absent'
                                : 'bg-ink text-night ring-ink'
                              : 'text-ink ring-white/20 enabled:hover:ring-sky'
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              )}

              {q.kind === 'TRUE_FALSE' && (
                <div role="radiogroup" aria-label={q.prompt} className="flex flex-wrap gap-2">
                  {[true, false].map((v) => {
                    const chosen = value.value === v;
                    const isRight = graded && q.correct === v;
                    return (
                      <button
                        key={String(v)}
                        type="button"
                        role="radio"
                        aria-checked={chosen}
                        disabled={!editable}
                        onClick={() => set(q.id, { value: v })}
                        className={`min-h-11 rounded-full px-5 text-sm font-bold ring-1 disabled:cursor-default ${
                          isRight ? 'bg-present text-night ring-present' : chosen ? (graded ? 'bg-absent text-night ring-absent' : 'bg-ink text-night ring-ink') : 'text-ink ring-white/20'
                        }`}
                      >
                        {v ? t('q.true') : t('q.false')}
                      </button>
                    );
                  })}
                </div>
              )}

              {q.kind === 'FILE' && (
                <div className="space-y-2 text-sm">
                  {files.length > 0 && (
                    <p>
                      {t('q.files')}:{' '}
                      {files.map((f, i) => (
                        <span key={f.id}>
                          {i > 0 && ', '}
                          <button type="button" onClick={() => void openFile(f.id)} className="font-semibold text-sky underline underline-offset-2">
                            {f.fileName}
                          </button>
                        </span>
                      ))}
                    </p>
                  )}
                  {editable && (
                    <input
                      type="file"
                      multiple
                      aria-label={t('ft.attach')}
                      accept="application/pdf,image/png,image/jpeg"
                      onChange={(e) => set(q.id, { files: Array.from(e.target.files ?? []).slice(0, 5) })}
                      className="block text-sm file:mr-3 file:rounded-full file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-sm file:font-bold file:text-night"
                    />
                  )}
                </div>
              )}

              {graded && (q.kind === 'MULTIPLE_CHOICE' || q.kind === 'TRUE_FALSE') && (
                <p className={`text-sm font-bold ${got === q.points ? 'text-present' : 'text-absent'}`}>
                  {got === q.points ? t('q.right') : t('q.wrong')}
                </p>
              )}
              {answer?.comment && (
                <blockquote className="border-l-4 border-gold-muted bg-board/60 px-4 py-2 text-sm">
                  <span className="block font-bold text-ink">{t('q.comment')}</span>
                  {answer.comment}
                </blockquote>
              )}
            </li>
          );
        })}
      </ol>

      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {editable && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="quiet" busy={busy === 'draft'} disabled={busy !== null} onClick={() => void send(false)}>
            {t('q.saveDraft')}
          </Button>
          <Button type="button" busy={busy === 'submit'} disabled={busy !== null} onClick={() => void send(true)}>
            {t('q.submit')}
          </Button>
        </div>
      )}
    </div>
  );
}
