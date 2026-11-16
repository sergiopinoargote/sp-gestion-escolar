'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Button, ButtonLink, ErrorNote, inputClass, Loading, Notice, PageHeader, panelClass, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { Course, Paginated, Subject, UserRow } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Tab = 'subjects' | 'students';

export default function CourseDetailPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const { t } = useI18n();
  const course = useApi<Course>(`/courses/${courseId}`);
  const [tab, setTab] = useState<Tab>('subjects');

  if (course.loading && !course.data) return <Loading />;
  if (course.error) return <ErrorNote error={course.error} onRetry={course.reload} />;
  if (!course.data) return null;
  const c = course.data;

  return (
    <>
      <PageHeader
        title={c.name}
        subtitle={c.capacity !== null ? t('course.capacityInfo', { n: c.enrolled, max: c.capacity }) : t('classes.students', { n: c.enrolled })}
        actions={
          <>
            <ButtonLink href={`/conducta/${c.id}`}>{t('course.tabConduct')}</ButtonLink>
            <ButtonLink href={`/asistencia/${c.id}`}>{t('classes.attendance')}</ButtonLink>
          </>
        }
      />
      <Tabs
        label={c.name}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'subjects', label: t('course.tabSubjects') },
          { value: 'students', label: t('course.tabStudents') },
        ]}
      />
      {tab === 'subjects' && <SubjectsEditor course={c} onSaved={course.reload} />}
      {tab === 'students' && <StudentsEditor course={c} onEnrolled={course.reload} />}
    </>
  );
}

interface Row {
  subjectId: string;
  teacherId: string;
  weeklyHours: string;
}

function SubjectsEditor({ course, onSaved }: { course: Course; onSaved: () => void }) {
  const { t, errorText } = useI18n();
  const subjects = useApi<Subject[]>('/subjects');
  const teachers = useApi<Paginated<UserRow>>('/users?role=TEACHER&pageSize=100');
  const [rows, setRows] = useState<Row[]>(
    course.subjects.map((s) => ({ subjectId: s.subject.id, teacherId: s.teacher.id, weeklyHours: String(s.weeklyHours) })),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const activeSubjects = subjects.data?.filter((s) => s.isActive) ?? [];
  const teacherList = teachers.data?.data.filter((u) => u.status !== 'SUSPENDED') ?? [];

  const update = (index: number, patch: Partial<Row>) => setRows((r) => r.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  function add() {
    const free = activeSubjects.find((s) => !rows.some((r) => r.subjectId === s.id));
    if (!free || !teacherList[0]) return;
    setRows((r) => [...r, { subjectId: free.id, teacherId: teacherList[0].id, weeklyHours: '4' }]);
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await api('PUT', `/courses/${course.id}/subjects`, {
        items: rows.map((r) => ({ subjectId: r.subjectId, teacherId: r.teacherId, weeklyHours: Number(r.weeklyHours) || 1 })),
      });
      setMessage({ tone: 'ok', text: t('course.subjectsSaved') });
      onSaved();
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  if (subjects.loading || teachers.loading) return <Loading />;

  return (
    <section>
      <p className="mb-4 text-sm text-muted">{t('course.subjectsHint')}</p>
      {activeSubjects.length === 0 && <p className="mb-4 text-sm text-absent">{t('course.noSubjectsCatalog')}</p>}
      {teacherList.length === 0 && <p className="mb-4 text-sm text-absent">{t('course.noTeachers')}</p>}
      {message && (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
      <ul className="space-y-2">
        {rows.map((row, index) => (
          <li key={index} className={`${panelClass} grid gap-3 py-3 sm:grid-cols-[1.4fr_1.4fr_0.5fr_auto] sm:items-center`}>
            <label className="text-sm">
              <span className="sr-only">{t('common.subject')}</span>
              <select value={row.subjectId} onChange={(e) => update(index, { subjectId: e.target.value })} className={inputClass}>
                {activeSubjects.map((s) => (
                  <option key={s.id} value={s.id} disabled={s.id !== row.subjectId && rows.some((r) => r.subjectId === s.id)}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="sr-only">{t('common.teacher')}</span>
              <select value={row.teacherId} onChange={(e) => update(index, { teacherId: e.target.value })} className={inputClass}>
                {teacherList.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.lastName}, {u.firstName}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                inputMode="numeric"
                aria-label={t('course.hours')}
                value={row.weeklyHours}
                onChange={(e) => update(index, { weeklyHours: e.target.value.replace(/\D/g, '') })}
                className={`${inputClass} w-16`}
              />
              <span className="text-muted">{t('course.hours')}</span>
            </label>
            <Button variant="quiet" onClick={() => setRows((r) => r.filter((_, i) => i !== index))}>
              {t('course.remove')}
            </Button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="quiet" onClick={add} disabled={activeSubjects.length === 0 || teacherList.length === 0}>
          {t('course.addSubject')}
        </Button>
        <Button onClick={() => void save()} busy={busy}>
          {busy ? t('common.saving') : t('course.saveSubjects')}
        </Button>
      </div>
    </section>
  );
}

function StudentsEditor({ course, onEnrolled }: { course: Course; onEnrolled: () => void }) {
  const { t, errorText } = useI18n();
  const roster = useApi<{ studentId: string; firstName: string; lastName: string }[]>(`/courses/${course.id}/students`);
  const students = useApi<Paginated<UserRow>>('/users?role=STUDENT&pageSize=100');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const enrolled = new Set(roster.data?.map((r) => r.studentId));
  const candidates = (students.data?.data ?? []).filter((u) => u.student && !enrolled.has(u.student.studentId));

  async function enroll() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await api<{ enrolled: number }>('POST', `/courses/${course.id}/enrollments`, { studentIds: selected });
      setMessage({ tone: 'ok', text: t('course.enrolled', { n: result.enrolled }) });
      setSelected([]);
      await roster.reload();
      onEnrolled();
    } catch (e) {
      setMessage({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  if (roster.loading || students.loading) return <Loading />;

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section>
        <h2 className="mb-3 font-serif text-xl font-semibold text-ink">{t('course.roster')}</h2>
        {roster.data && roster.data.length === 0 ? (
          <p className="text-sm text-muted">{t('common.noStudents')}</p>
        ) : (
          <ol className="divide-y divide-line rounded-[24px] bg-surface ring-1 ring-line">
            {roster.data?.map((r, i) => (
              <li key={r.studentId} className="flex gap-3 px-4 py-2">
                <span className="figures w-6 text-right text-sm text-muted">{i + 1}</span>
                <span>
                  {r.lastName}, {r.firstName}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section>
        <h2 className="mb-1 font-serif text-xl font-semibold text-ink">{t('course.enrollTitle')}</h2>
        <p className="mb-3 text-sm text-muted">{t('course.enrollHint')}</p>
        {message && (
          <div className="mb-3">
            <Notice tone={message.tone}>{message.text}</Notice>
          </div>
        )}
        {candidates.length === 0 ? (
          <p className="text-sm text-muted">{t('course.noCandidates')}</p>
        ) : (
          <>
            <fieldset className="max-h-80 space-y-1 overflow-y-auto rounded-[24px] bg-surface p-3 ring-1 ring-line">
              <legend className="sr-only">{t('course.enrollTitle')}</legend>
              {candidates.map((u) => {
                const id = u.student!.studentId;
                return (
                  <label key={id} className="flex cursor-pointer items-center gap-3 rounded px-2 py-1.5 hover:bg-board">
                    <input
                      type="checkbox"
                      checked={selected.includes(id)}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, id] : s.filter((x) => x !== id)))}
                      className="size-4 accent-[var(--color-navy)]"
                    />
                    <span>
                      {u.lastName}, {u.firstName}
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <Button className="mt-3" onClick={() => void enroll()} busy={busy} disabled={selected.length === 0}>
              {t('course.enroll')}
            </Button>
          </>
        )}
      </section>
    </div>
  );
}
