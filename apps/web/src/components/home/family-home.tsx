'use client';

import { formatDate, formatGrade } from '@/lib/format';
import { type MessageKey, useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import { useApi } from '@/lib/use-api';
import type { Report, StudentAssignment } from '../family/types';
import { useStudentPicker } from '../student-picker';
import { ButtonLink, ErrorNote, Loading, Section } from '../ui';

export function finalStatusKey(status: string, countryCode: string): MessageKey {
  if (status === 'SUPPLEMENTARY') return countryCode === 'IT' ? 'final.SUPPLEMENTARY.IT' : 'final.SUPPLEMENTARY.EC';
  return (['PASSED', 'FAILED'].includes(status) ? `final.${status}` : 'final.IN_PROGRESS') as MessageKey;
}

export function FamilyHome() {
  const { student, picker, empty } = useStudentPicker();
  if (empty) return empty;
  return (
    <>
      {picker}
      {student && <Overview key={student.studentId} studentId={student.studentId} isSelf={student.isSelf} />}
    </>
  );
}

function Overview({ studentId, isSelf }: { studentId: string; isSelf: boolean }) {
  const me = useMe();
  const { t } = useI18n();
  const { locale, timezone } = me.user.institution;
  const tasks = useApi<StudentAssignment[]>(`/students/${studentId}/assignments?status=pending`);
  const report = useApi<Report>(`/students/${studentId}/report`);

  return (
    <div className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
      <Section title={isSelf ? t('home.yourPendingTasks') : t('home.pendingTasks')} aside={<ButtonLink href="/tareas">{t('home.seeAll')}</ButtonLink>}>
        {tasks.loading && <Loading />}
        {tasks.error && <ErrorNote error={tasks.error} onRetry={tasks.reload} />}
        {tasks.data && tasks.data.length === 0 && <p className="text-sm text-muted">{t('home.noPending')}</p>}
        {tasks.data && tasks.data.length > 0 && (
          <ul className="divide-y divide-line rounded-[24px] bg-surface ring-1 ring-line">
            {tasks.data.slice(0, 5).map((task) => (
              <li key={task.id} className="flex items-baseline justify-between gap-4 px-5 py-3">
                <span>
                  <span className="block font-medium text-ink">{task.title}</span>
                  <span className="text-sm text-muted">{task.subject}</span>
                </span>
                <span className={`shrink-0 text-sm ${task.overdue ? 'font-semibold text-absent' : 'text-muted'}`}>
                  {task.overdue
                    ? t('home.overdue')
                    : t('home.due', {
                        date: formatDate(task.dueAt, locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: timezone }),
                      })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('nav.report')} aside={<ButtonLink href="/boletin">{t('home.open')}</ButtonLink>}>
        {report.loading && <Loading />}
        {report.error && <ErrorNote error={report.error} onRetry={report.reload} />}
        {report.data && (
          <div className="rounded-[24px] bg-surface px-6 py-5 ring-1 ring-line">
            <p className="text-sm text-muted">{t('home.overall', { course: report.data.student.course })}</p>
            <p className="figures mt-1 text-6xl leading-none font-semibold text-ink">
              {formatGrade(report.data.overall.average, locale, me.country.grading.scale.decimals)}
            </p>
            <p className="mt-3 text-sm">
              {t(finalStatusKey(report.data.overall.status, me.country.countryCode))}
              <span className="text-muted">
                {' · '}
                {report.data.attendance.absences === 1 ? t('home.absencesOne') : t('home.absences', { n: report.data.attendance.absences })}
              </span>
            </p>
          </div>
        )}
      </Section>
    </div>
  );
}
