'use client';

import { Button, Field, inputClass } from '@/components/ui';
import { type MessageKey, useI18n } from '@/lib/i18n';
import type { LibraryResource, QuestionKind } from '@/lib/types';
import { useApi } from '@/lib/use-api';

/** Pregunta mientras el docente la edita (textos sin convertir todavía a números). */
export interface QuestionDraft {
  kind: QuestionKind;
  prompt: string;
  points: string;
  options: string[];
  correct: number | boolean | null;
  resourceId: string;
  pageFrom: string;
  pageTo: string;
}

const KINDS: QuestionKind[] = ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'TEXT', 'FILE'];

export const newQuestion = (kind: QuestionKind = 'MULTIPLE_CHOICE'): QuestionDraft => ({
  kind,
  prompt: '',
  points: '1',
  options: kind === 'MULTIPLE_CHOICE' ? ['', ''] : [],
  correct: kind === 'TRUE_FALSE' ? true : kind === 'MULTIPLE_CHOICE' ? 0 : null,
  resourceId: '',
  pageFrom: '',
  pageTo: '',
});

const num = (text: string) => Number(text.replace(',', '.'));
export const draftsTotal = (drafts: QuestionDraft[]) => Math.round(drafts.reduce((t, q) => t + (num(q.points) || 0), 0) * 100) / 100;

export const draftsReady = (drafts: QuestionDraft[]) =>
  drafts.every(
    (q) => q.prompt.trim() && num(q.points) > 0 && (q.kind !== 'MULTIPLE_CHOICE' || q.options.every((o) => o.trim())),
  );

/** Convierte los borradores al formato que espera la API. */
export const toPayload = (drafts: QuestionDraft[]) =>
  drafts.map((q) => ({
    kind: q.kind,
    prompt: q.prompt.trim(),
    points: num(q.points),
    ...(q.kind === 'MULTIPLE_CHOICE' ? { options: q.options.map((o) => o.trim()), correct: q.correct } : {}),
    ...(q.kind === 'TRUE_FALSE' ? { correct: q.correct } : {}),
    ...(q.resourceId
      ? {
          resourceId: q.resourceId,
          // Una sola página escrita vale como "desde" y "hasta".
          ...(q.pageFrom || q.pageTo ? { pageFrom: Number(q.pageFrom || q.pageTo), pageTo: Number(q.pageTo || q.pageFrom) } : {}),
        }
      : {}),
  }));

export function QuestionEditor({ value, onChange }: { value: QuestionDraft[]; onChange: (next: QuestionDraft[]) => void }) {
  const { t } = useI18n();
  const books = useApi<LibraryResource[]>('/library/resources?kind=STUDENT_TEXT');
  const update = (index: number, change: Partial<QuestionDraft>) =>
    onChange(value.map((q, i) => (i === index ? { ...q, ...change } : q)));

  return (
    <fieldset className="space-y-4 sm:col-span-2">
      <legend className="font-serif text-2xl font-bold text-ink">{t('q.section')}</legend>
      <p className="text-sm text-muted">{t('q.hint')}</p>

      {value.map((q, index) => (
        <div key={index} className="space-y-3 rounded-[20px] bg-[#0b1629] p-4 ring-1 ring-line">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-serif text-lg font-bold text-gold">{t('q.number', { n: index + 1 })}</span>
            <Button type="button" variant="quiet" onClick={() => onChange(value.filter((_, i) => i !== index))}>
              {t('lib.remove')}
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
            <Field label={t('tt.type')}>
              <select
                value={q.kind}
                onChange={(e) => update(index, { ...newQuestion(e.target.value as QuestionKind), prompt: q.prompt, points: q.points })}
                className={inputClass}
              >
                {KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`q.kind.${kind}` as MessageKey)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('q.points')}>
              <input inputMode="decimal" value={q.points} onChange={(e) => update(index, { points: e.target.value })} className={`${inputClass} figures`} />
            </Field>
          </div>
          <Field label={t('q.prompt')}>
            <textarea rows={2} maxLength={4000} value={q.prompt} onChange={(e) => update(index, { prompt: e.target.value })} className={inputClass} />
          </Field>

          {q.kind === 'MULTIPLE_CHOICE' && (
            <div role="radiogroup" aria-label={t('q.correct')} className="space-y-2">
              {q.options.map((option, oi) => (
                <div key={oi} className="flex items-center gap-2">
                  <label className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-muted">
                    <input
                      type="radio"
                      name={`correct-${index}`}
                      checked={q.correct === oi}
                      onChange={() => update(index, { correct: oi })}
                      className="size-4 accent-[#5fd39a]"
                    />
                    {t('q.correct')}
                  </label>
                  <input
                    aria-label={t('q.option', { n: oi + 1 })}
                    placeholder={t('q.option', { n: oi + 1 })}
                    value={option}
                    maxLength={500}
                    onChange={(e) => update(index, { options: q.options.map((o, i) => (i === oi ? e.target.value : o)) })}
                    className={inputClass}
                  />
                  {q.options.length > 2 && (
                    <button
                      type="button"
                      aria-label={`${t('lib.remove')} ${t('q.option', { n: oi + 1 })}`}
                      onClick={() =>
                        update(index, {
                          options: q.options.filter((_, i) => i !== oi),
                          correct: q.correct === oi ? 0 : typeof q.correct === 'number' && q.correct > oi ? q.correct - 1 : q.correct,
                        })
                      }
                      className="grid size-9 shrink-0 place-items-center rounded-full text-muted ring-1 ring-white/15 hover:text-ink"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              {q.options.length < 6 && (
                <Button type="button" variant="quiet" onClick={() => update(index, { options: [...q.options, ''] })}>
                  {t('q.addOption')}
                </Button>
              )}
            </div>
          )}

          {q.kind === 'TRUE_FALSE' && (
            <div role="radiogroup" aria-label={t('q.correct')} className="flex gap-2">
              {[true, false].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  role="radio"
                  aria-checked={q.correct === v}
                  onClick={() => update(index, { correct: v })}
                  className={`min-h-11 rounded-full px-5 text-sm font-bold ${q.correct === v ? 'bg-present text-night' : 'text-ink ring-1 ring-white/20'}`}
                >
                  {v ? t('q.true') : t('q.false')}
                </button>
              ))}
            </div>
          )}

          {(books.data?.length ?? 0) > 0 && (
            <div className="grid gap-3 sm:grid-cols-[1fr_7rem_7rem]">
              <Field label={t('q.book')}>
                <select value={q.resourceId} onChange={(e) => update(index, { resourceId: e.target.value })} className={inputClass}>
                  <option value="">{t('q.noBook')}</option>
                  {books.data?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                </select>
              </Field>
              {q.resourceId && (
                <>
                  <Field label={t('lib.from')}>
                    <input type="number" min={1} value={q.pageFrom} onChange={(e) => update(index, { pageFrom: e.target.value })} className={inputClass} />
                  </Field>
                  <Field label={t('lib.to')}>
                    <input type="number" min={1} value={q.pageTo} onChange={(e) => update(index, { pageTo: e.target.value })} className={inputClass} />
                  </Field>
                </>
              )}
            </div>
          )}
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="quiet" onClick={() => onChange([...value, newQuestion()])}>
          {t('q.add')}
        </Button>
        {value.length > 0 && <span className="figures text-sm font-bold text-gold">{t('q.total', { n: draftsTotal(value) })}</span>}
      </div>
    </fieldset>
  );
}
