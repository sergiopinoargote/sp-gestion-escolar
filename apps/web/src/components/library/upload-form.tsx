'use client';

import { useState } from 'react';
import { Button, ErrorNote, Field, inputClass, panelClass } from '@/components/ui';
import { api, uploadLibraryFile } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { Course, GradeLevel, LibraryKind, LibraryResource, LibraryUnit, Subject } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type UnitRow = { number: string; title: string; startPage: string; endPage: string };

const toRow = (u: LibraryUnit): UnitRow => ({
  number: String(u.number),
  title: u.title,
  startPage: String(u.startPage),
  endPage: String(u.endPage),
});

/**
 * Subida de un libro nuevo, o edición de uno existente (`resource`).
 * Dirección: elige grado y materia. Docente: elige una de sus clases.
 */
export function LibraryForm({
  resource,
  onDone,
  onCancel,
}: {
  resource?: LibraryResource;
  onDone: (saved: LibraryResource) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const me = useMe();
  const manager = me.user.permissions.includes('library:manage');
  const editing = Boolean(resource);

  const gradeLevels = useApi<GradeLevel[]>(!editing && manager ? '/grade-levels' : null);
  const subjects = useApi<Subject[]>(!editing && manager ? '/subjects' : null);
  const courses = useApi<Course[]>(!editing && !manager ? '/courses' : null);
  const myClasses = (courses.data ?? []).flatMap((course) =>
    course.subjects
      .filter((s) => s.teacher.id === me.user.id)
      .map((s) => ({ id: s.courseSubjectId, label: `${s.subject.name} · ${course.name}` })),
  );

  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<LibraryKind>(resource?.kind ?? 'STUDENT_TEXT');
  const [title, setTitle] = useState(resource?.title ?? '');
  const [publisher, setPublisher] = useState(resource?.publisher ?? '');
  const [edition, setEdition] = useState(resource?.edition ?? '');
  const [pageCount, setPageCount] = useState(resource?.pageCount ? String(resource.pageCount) : '');
  const [gradeLevelId, setGradeLevelId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [courseSubjectId, setCourseSubjectId] = useState('');
  const [rights, setRights] = useState(editing);
  const [units, setUnits] = useState<UnitRow[]>(resource?.units.map(toRow) ?? []);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const scopeReady = editing || (manager ? gradeLevelId && subjectId : courseSubjectId);
  const ready = title.trim() && rights && scopeReady && (editing || file) && units.every((u) => u.title.trim() && u.startPage && u.endPage);

  const setUnit = (index: number, change: Partial<UnitRow>) =>
    setUnits((rows) => rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  const addUnit = () => {
    const last = units.at(-1);
    setUnits([
      ...units,
      { number: String(units.length + 1), title: '', startPage: last ? String(Number(last.endPage) + 1) : '1', endPage: '' },
    ]);
  };

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payloadUnits = units.map((u) => ({
        number: Number(u.number),
        title: u.title.trim(),
        startPage: Number(u.startPage),
        endPage: Number(u.endPage),
      }));
      const common = {
        kind,
        title: title.trim(),
        publisher: publisher.trim() || undefined,
        edition: edition.trim() || undefined,
        pageCount: pageCount ? Number(pageCount) : undefined,
        units: payloadUnits,
      };
      let saved: LibraryResource;
      if (resource) {
        saved = await api<LibraryResource>('PATCH', `/library/resources/${resource.id}`, common);
      } else {
        setProgress(0);
        const uploaded = await uploadLibraryFile(file as File, setProgress);
        saved = await api<LibraryResource>('POST', '/library/resources', {
          ...common,
          fileId: uploaded.id,
          rightsConfirmed: rights,
          ...(manager ? { gradeLevelId, subjectId } : { courseSubjectId }),
        });
      }
      onDone(saved);
    } catch (e) {
      setError(e);
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <form onSubmit={submit} className={`${panelClass} mb-10 space-y-6`} aria-labelledby="library-form-title">
      <h2 id="library-form-title" className="font-serif text-3xl font-bold text-ink">
        {editing ? t('lib.editTitle') : t('lib.formTitle')}
      </h2>

      <div className="grid gap-4 sm:grid-cols-2">
        {!editing && (
          <Field label={t('lib.file')} hint={t('lib.fileHint')}>
            <input
              type="file"
              accept="application/pdf"
              required
              onChange={(e) => {
                const chosen = e.target.files?.[0] ?? null;
                setFile(chosen);
                if (chosen && !title) setTitle(chosen.name.replace(/\.pdf$/i, ''));
              }}
              className={`${inputClass} file:mr-3 file:rounded-full file:border-0 file:bg-ink file:px-3 file:py-1 file:text-sm file:font-bold file:text-night`}
            />
          </Field>
        )}
        <Field label={t('lib.kind')}>
          <select value={kind} onChange={(e) => setKind(e.target.value as LibraryKind)} className={inputClass}>
            <option value="STUDENT_TEXT">{t('lib.tabTexts')}</option>
            <option value="TEACHER_GUIDE">{t('lib.tabGuides')}</option>
          </select>
        </Field>
        <Field label={t('lib.bookTitle')}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} className={inputClass} />
        </Field>
        <Field label={t('lib.publisher')}>
          <input value={publisher} onChange={(e) => setPublisher(e.target.value)} maxLength={150} className={inputClass} />
        </Field>
        <Field label={t('lib.edition')}>
          <input value={edition} onChange={(e) => setEdition(e.target.value)} maxLength={80} className={inputClass} />
        </Field>
        <Field label={t('lib.pageCount')}>
          <input type="number" min={1} max={5000} value={pageCount} onChange={(e) => setPageCount(e.target.value)} className={inputClass} />
        </Field>
        {!editing && manager && (
          <>
            <Field label={t('lib.grade')}>
              <select value={gradeLevelId} onChange={(e) => setGradeLevelId(e.target.value)} required className={inputClass}>
                <option value="" />
                {gradeLevels.data?.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('common.subject')}>
              <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} required className={inputClass}>
                <option value="" />
                {subjects.data?.filter((s) => s.isActive).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        {!editing && !manager && (
          <Field label={t('lib.forClassLabel')}>
            <select value={courseSubjectId} onChange={(e) => setCourseSubjectId(e.target.value)} required className={inputClass}>
              <option value="" />
              {myClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>

      <fieldset className="space-y-3">
        <legend className="font-serif text-xl font-bold text-ink">{t('lib.unitsTitle')}</legend>
        <p className="text-sm text-muted">{t('lib.unitsHint')}</p>
        {units.map((unit, index) => (
          <div key={index} className="grid grid-cols-[4.5rem_1fr] gap-2 sm:grid-cols-[4.5rem_1fr_7rem_7rem_auto] sm:items-end">
            <Field label={t('lib.unitNumber')}>
              <input type="number" min={1} max={99} value={unit.number} onChange={(e) => setUnit(index, { number: e.target.value })} className={inputClass} />
            </Field>
            <Field label={t('lib.unitTitle')}>
              <input value={unit.title} onChange={(e) => setUnit(index, { title: e.target.value })} maxLength={200} className={inputClass} />
            </Field>
            <Field label={t('lib.from')}>
              <input type="number" min={1} value={unit.startPage} onChange={(e) => setUnit(index, { startPage: e.target.value })} className={inputClass} />
            </Field>
            <Field label={t('lib.to')}>
              <input type="number" min={1} value={unit.endPage} onChange={(e) => setUnit(index, { endPage: e.target.value })} className={inputClass} />
            </Field>
            <Button type="button" variant="quiet" onClick={() => setUnits(units.filter((_, i) => i !== index))}>
              {t('lib.remove')}
            </Button>
          </div>
        ))}
        <Button type="button" variant="quiet" onClick={addUnit}>
          {t('lib.addUnit')}
        </Button>
      </fieldset>

      {!editing && (
        <label className="flex items-start gap-3 text-sm text-text">
          <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-0.5 size-5 accent-[#edca6b]" />
          <span>{t('lib.rights')}</span>
        </label>
      )}

      {error !== null && <ErrorNote error={error} />}

      {progress !== null && (
        <div className="space-y-2" role="status">
          <div className="h-3 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-gold transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="text-sm text-muted">{t('lib.uploading', { pct: Math.round(progress * 100) })}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy} disabled={!ready}>
          {t('lib.save')}
        </Button>
        <Button type="button" variant="quiet" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}
