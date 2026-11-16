'use client';

import { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import { Empty } from './ui';

/** Elige el estudiante a consultar: el propio, o uno de los hijos del representante. */
export function useStudentPicker() {
  const me = useMe();
  const { t } = useI18n();
  const [studentId, setStudentId] = useState<string | null>(me.students[0]?.studentId ?? null);
  const current = me.students.find((s) => s.studentId === studentId) ?? null;

  const picker =
    me.students.length > 1 ? (
      <div role="tablist" aria-label={t('picker.label')} className="mb-6 flex flex-wrap gap-2 print:hidden">
        {me.students.map((s) => (
          <button
            key={s.studentId}
            role="tab"
            aria-selected={s.studentId === studentId}
            onClick={() => setStudentId(s.studentId)}
            className={`rounded-full px-4 py-1.5 text-sm ring-1 transition-colors ${
              s.studentId === studentId ? 'bg-navy text-night ring-navy' : 'bg-surface text-ink ring-line hover:ring-navy-soft'
            }`}
          >
            {s.firstName} {s.lastName}
          </button>
        ))}
      </div>
    ) : null;

  const empty = me.students.length === 0 ? <Empty title={t('picker.none')}>{t('picker.noneHint')}</Empty> : null;
  return { student: current, picker, empty };
}
