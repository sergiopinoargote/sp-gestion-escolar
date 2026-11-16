'use client';

import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { Course } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { ButtonLink, Empty, ErrorNote, Loading } from '../ui';

/** Las materias que dicta el docente en el año actual, con acceso a lista, notas, tareas y conducta. */
export function TeacherClasses() {
  const me = useMe();
  const { t } = useI18n();
  const courses = useApi<Course[]>('/courses');

  if (courses.loading) return <Loading />;
  if (courses.error) return <ErrorNote error={courses.error} onRetry={courses.reload} />;

  const mine = (courses.data ?? [])
    .map((course) => ({
      course,
      subjects: course.subjects.filter((s) => s.teacher.id === me.user.id),
      isTutor: course.tutor?.id === me.user.id,
    }))
    .filter((entry) => entry.subjects.length > 0 || entry.isTutor);

  if (mine.length === 0) return <Empty title={t('classes.none')}>{t('classes.noneHint')}</Empty>;

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-[24px] bg-surface ring-1 ring-line">
      {mine.map(({ course, subjects, isTutor }) => (
        <li key={course.id} className="grid gap-4 px-5 py-5 sm:grid-cols-[minmax(0,14rem)_1fr]">
          <div>
            <p className="font-serif text-xl font-semibold text-ink">{course.name}</p>
            <p className="mt-0.5 text-sm text-muted">
              {t('classes.students', { n: course.enrolled })}
              {isTutor ? ` · ${t('classes.tutor')}` : ''}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <ButtonLink href={`/asistencia/${course.id}`} variant="primary">
                {t('classes.attendance')}
              </ButtonLink>
              {isTutor && <ButtonLink href={`/conducta/${course.id}`}>{t('classes.conduct')}</ButtonLink>}
            </div>
          </div>
          <ul className="space-y-2">
            {subjects.map((s) => (
              <li key={s.courseSubjectId} className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-board/70 px-4 py-2.5">
                <span>
                  <span className="font-medium text-ink">{s.subject.name}</span>
                  <span className="ml-2 text-sm text-muted">{t('classes.hours', { n: s.weeklyHours })}</span>
                </span>
                <span className="flex gap-2">
                  <ButtonLink href={`/calificaciones/${s.courseSubjectId}`}>{t('classes.grades')}</ButtonLink>
                  <ButtonLink href={`/tareas-clase/${s.courseSubjectId}`}>{t('classes.tasks')}</ButtonLink>
                </span>
              </li>
            ))}
            {subjects.length === 0 && <li className="text-sm text-muted">{t('classes.noSubjects')}</li>}
          </ul>
        </li>
      ))}
    </ul>
  );
}
