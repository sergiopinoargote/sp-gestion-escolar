'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { LibraryForm } from '@/components/library/upload-form';
import { Button, Empty, ErrorNote, Loading, Notice, PageHeader, Tabs, inputClass } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { LibraryKind, LibraryResource } from '@/lib/types';
import { useApi } from '@/lib/use-api';

const uniqueBy = <T extends { id: string }>(items: (T | null)[]) =>
  [...new Map(items.filter((i): i is T => i !== null).map((i) => [i.id, i])).values()];

export default function LibraryPage() {
  const { t } = useI18n();
  const me = useMe();
  const isStaff = me.user.permissions.includes('library:write');
  const [kind, setKind] = useState<LibraryKind>('STUDENT_TEXT');
  const [gradeId, setGradeId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState(false);
  const { data, error, loading, reload } = useApi<LibraryResource[]>(`/library/resources?kind=${kind}`);

  const grades = useMemo(() => uniqueBy((data ?? []).map((r) => r.gradeLevel)), [data]);
  const subjects = useMemo(() => uniqueBy((data ?? []).map((r) => r.subject)), [data]);
  const shown = (data ?? []).filter((r) => (!gradeId || r.gradeLevel?.id === gradeId) && (!subjectId || r.subject?.id === subjectId));

  return (
    <>
      <PageHeader
        title={t('lib.title')}
        subtitle={isStaff ? t('lib.subtitle') : t('lib.subtitleStudent')}
        actions={
          isStaff && !uploading ? (
            <Button
              onClick={() => {
                setUploading(true);
                setSaved(false);
              }}
            >
              {t('lib.upload')}
            </Button>
          ) : undefined
        }
      />

      {uploading && (
        <LibraryForm
          onCancel={() => setUploading(false)}
          onDone={(resource) => {
            setUploading(false);
            setSaved(true);
            setKind(resource.kind);
            void reload();
          }}
        />
      )}
      {saved && (
        <div className="mb-6">
          <Notice>{t('lib.saved')}</Notice>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        {isStaff ? (
          <Tabs
            label={t('lib.kind')}
            value={kind}
            onChange={(value) => {
              setKind(value);
              setGradeId('');
              setSubjectId('');
            }}
            options={[
              { value: 'STUDENT_TEXT', label: t('lib.tabTexts') },
              { value: 'TEACHER_GUIDE', label: t('lib.tabGuides') },
            ]}
          />
        ) : (
          <span />
        )}
        {(grades.length > 1 || subjects.length > 1) && (
          <div className="mb-6 flex flex-wrap gap-2">
            {grades.length > 1 && (
              <select aria-label={t('lib.grade')} value={gradeId} onChange={(e) => setGradeId(e.target.value)} className={`${inputClass} w-auto`}>
                <option value="">{t('lib.allGrades')}</option>
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            )}
            {subjects.length > 1 && (
              <select aria-label={t('common.subject')} value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className={`${inputClass} w-auto`}>
                <option value="">{t('lib.allSubjects')}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {loading && !data && <Loading />}
      {error && <ErrorNote error={error} onRetry={reload} />}
      {data && shown.length === 0 && (
        <Empty title={t('lib.empty')}>{isStaff ? t('lib.emptyStaff') : t('lib.emptyStudent')}</Empty>
      )}

      {shown.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((book) => (
            <li key={book.id}>
              <Link
                href={`/biblioteca/${book.id}`}
                className="group flex h-full min-h-56 flex-col justify-between gap-6 rounded-[24px] bg-surface p-6 ring-1 ring-line transition-colors hover:ring-sky focus-visible:outline-2 focus-visible:outline-gold"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2 text-xs font-bold">
                    <span className={`rounded-full px-3 py-1 text-night ${book.kind === 'STUDENT_TEXT' ? 'bg-gold' : 'bg-sky'}`}>
                      {book.kind === 'STUDENT_TEXT' ? t('lib.kindText') : t('lib.kindGuide')}
                    </span>
                    {book.courseSubject && (
                      <span className="rounded-full px-3 py-1 text-ink ring-1 ring-white/20">{t('lib.forClass', { course: book.courseSubject.course })}</span>
                    )}
                  </div>
                  <h2 className="font-serif text-2xl leading-tight font-bold text-ink group-hover:text-gold">{book.title}</h2>
                  {book.publisher && <p className="text-sm text-muted">{[book.publisher, book.edition].filter(Boolean).join(', ')}</p>}
                </div>
                <div className="flex items-end justify-between gap-3 text-sm">
                  <span className="text-text">{[book.subject?.name, book.gradeLevel?.name].filter(Boolean).join(' · ')}</span>
                  {book.units.length > 0 && (
                    <span className="figures shrink-0 text-muted">{t('lib.units', { n: book.units.length })}</span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
