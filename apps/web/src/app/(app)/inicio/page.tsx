'use client';

import { DirectorHome } from '@/components/home/director-home';
import { FamilyHome } from '@/components/home/family-home';
import { TeacherClasses } from '@/components/home/teacher-classes';
import { PageHeader, Section } from '@/components/ui';
import { formatDate, todayIn } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useMe, useSession } from '@/lib/session';

export default function HomePage() {
  const me = useMe();
  const { has } = useSession();
  const { t } = useI18n();
  const today = formatDate(todayIn(me.user.institution.timezone), me.user.institution.locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <>
      <PageHeader title={t('home.hello', { name: me.user.firstName })} subtitle={today.charAt(0).toUpperCase() + today.slice(1)} />
      {has('DIRECTOR', 'SUPER_ADMIN') && <DirectorHome />}
      {has('TEACHER') && (
        <Section title={t('home.yourClasses')}>
          <TeacherClasses />
        </Section>
      )}
      {has('STUDENT', 'GUARDIAN') && <FamilyHome />}
    </>
  );
}
