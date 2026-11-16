'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, Empty, ErrorNote, Field, inputClass, Loading, PageHeader, panelClass } from '@/components/ui';
import { api } from '@/lib/api';
import { fullName } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { Course, GradeLevel, Paginated, UserRow } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { useCurrentYear } from '@/lib/use-current-year';

export default function CoursesPage() {
  const { t } = useI18n();
  const courses = useApi<Course[]>('/courses');
  const { year } = useCurrentYear();
  const [creating, setCreating] = useState(false);

  return (
    <>
      <PageHeader
        title={t('nav.courses')}
        subtitle={t('courses.subtitle')}
        actions={
          year && (
            <Button variant={creating ? 'quiet' : 'primary'} onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
              {creating ? t('common.cancel') : t('courses.new')}
            </Button>
          )
        }
      />
      {creating && year && (
        <NewCourse
          academicYearId={year.id}
          onCreated={() => {
            setCreating(false);
            void courses.reload();
          }}
        />
      )}
      {courses.loading && <Loading />}
      {courses.error && <ErrorNote error={courses.error} onRetry={courses.reload} />}
      {courses.data && courses.data.length === 0 && (
        <Empty title={year ? t('courses.empty') : t('common.noYear')}>{year ? t('courses.emptyHint') : t('common.noYearHint')}</Empty>
      )}
      {courses.data && courses.data.length > 0 && (
        <div className="overflow-x-auto rounded-[24px] bg-surface ring-1 ring-line">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <caption className="sr-only">{t('courses.caption')}</caption>
            <thead className="border-b border-line text-muted">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">{t('courses.course')}</th>
                <th scope="col" className="px-5 py-3 font-medium">{t('courses.tutor')}</th>
                <th scope="col" className="px-5 py-3 font-medium">{t('courses.subjects')}</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">{t('courses.enrolled')}</th>
                <th scope="col" className="px-5 py-3"><span className="sr-only">{t('courses.manage')}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {courses.data.map((course) => (
                <tr key={course.id} className="align-top">
                  <th scope="row" className="px-5 py-4 font-serif text-base font-semibold text-ink">{course.name}</th>
                  <td className="px-5 py-4">{course.tutor ? fullName(course.tutor) : <span className="text-muted">{t('courses.noTutor')}</span>}</td>
                  <td className="px-5 py-4">
                    {course.subjects.length === 0 ? (
                      <span className="text-muted">{t('courses.noSubjects')}</span>
                    ) : (
                      <ul className="space-y-0.5">
                        {course.subjects.map((s) => (
                          <li key={s.courseSubjectId}>
                            {s.subject.name} <span className="text-muted">· {fullName(s.teacher)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="figures px-5 py-4 text-right text-lg">
                    {course.enrolled}
                    {course.capacity !== null && <span className="text-sm text-muted"> / {course.capacity}</span>}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Link href={`/cursos/${course.id}`} className="font-semibold text-navy underline underline-offset-2">
                      {t('courses.manage')}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function NewCourse({ academicYearId, onCreated }: { academicYearId: string; onCreated: () => void }) {
  const me = useMe();
  const { t, errorText } = useI18n();
  const grades = useApi<GradeLevel[]>('/grade-levels');
  const teachers = useApi<Paginated<UserRow>>('/users?role=TEACHER&pageSize=100');
  const [form, setForm] = useState({ gradeLevelId: '', section: 'A', tutorId: '', capacity: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gradeLevelId = form.gradeLevelId || grades.data?.[0]?.id || '';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/courses', {
        academicYearId,
        gradeLevelId,
        section: form.section,
        tutorId: form.tutorId || undefined,
        capacity: form.capacity ? Number(form.capacity) : undefined,
      });
      onCreated();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  if (grades.data && grades.data.length === 0) return <p className="mb-6 text-sm text-absent">{t('courses.noGrades')}</p>;

  return (
    <form onSubmit={submit} className={`${panelClass} mb-8 grid gap-4 sm:grid-cols-[1.5fr_0.6fr_1.4fr_0.6fr_auto] sm:items-end`}>
      <Field label={t('courses.grade')}>
        <select value={gradeLevelId} onChange={(e) => setForm((f) => ({ ...f, gradeLevelId: e.target.value }))} className={inputClass}>
          {grades.data?.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={me.country.labels.section ?? t('courses.section')}>
        <input required maxLength={10} value={form.section} onChange={(e) => setForm((f) => ({ ...f, section: e.target.value }))} className={inputClass} />
      </Field>
      <Field label={t('courses.tutor')}>
        <select value={form.tutorId} onChange={(e) => setForm((f) => ({ ...f, tutorId: e.target.value }))} className={inputClass}>
          <option value="">{t('common.none')}</option>
          {teachers.data?.data.map((u) => (
            <option key={u.id} value={u.id}>
              {u.lastName}, {u.firstName}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('courses.capacity')}>
        <input inputMode="numeric" value={form.capacity} onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value.replace(/\D/g, '') }))} className={inputClass} />
      </Field>
      <Button type="submit" busy={busy} disabled={!gradeLevelId}>
        {busy ? t('common.creating') : t('common.create')}
      </Button>
      {error && <p role="alert" className="text-sm text-absent sm:col-span-5">{error}</p>}
    </form>
  );
}
