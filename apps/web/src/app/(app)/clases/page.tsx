'use client';

import { TeacherClasses } from '@/components/home/teacher-classes';
import { PageHeader } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

export default function ClassesPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('nav.classes')} subtitle={t('classes.subtitle')} />
      <TeacherClasses />
    </>
  );
}
