'use client';

import { useState } from 'react';
import { Button, Empty, ErrorNote, inputClass, Loading, PageHeader, Tabs } from '@/components/ui';
import { api, openFile } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import { useApi } from '@/lib/use-api';

interface Justification {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  student: { name: string };
  course: string;
  fromDate: string;
  toDate: string;
  reason: string;
  attachment: { id: string; fileName: string } | null;
  submittedBy: string;
  reviewedBy: string | null;
  reviewNote: string | null;
}

type Status = Justification['status'];

export default function JustificationsPage() {
  const { t } = useI18n();
  const me = useMe();
  const [tab, setTab] = useState<Status>('PENDING');
  const { data, error, loading, reload } = useApi<{ data: Justification[] }>(`/justifications?status=${tab}&pageSize=50`);

  return (
    <>
      <PageHeader title={t('nav.justifications')} subtitle={t('just.subtitle')} />
      <Tabs
        label={t('just.state')}
        value={tab}
        onChange={setTab}
        options={(['PENDING', 'APPROVED', 'REJECTED'] as const).map((s) => ({ value: s, label: t(`just.${s}`) }))}
      />
      {loading && <Loading />}
      {error && <ErrorNote error={error} onRetry={reload} />}
      {data && data.data.length === 0 && (
        <Empty title={tab === 'PENDING' ? t('just.emptyPending') : t('just.empty')}>{tab === 'PENDING' && t('just.emptyPendingHint')}</Empty>
      )}
      {data && data.data.length > 0 && (
        <ul className="space-y-3">
          {data.data.map((j) => (
            <JustificationItem key={j.id} item={j} locale={me.user.institution.locale} onReviewed={reload} />
          ))}
        </ul>
      )}
    </>
  );
}

function JustificationItem({ item, locale, onReviewed }: { item: Justification; locale: string; onReviewed: () => void }) {
  const { t, errorText } = useI18n();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'APPROVED' | 'REJECTED' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const range =
    item.fromDate === item.toDate
      ? formatDate(item.fromDate, locale, { day: 'numeric', month: 'long' })
      : `${formatDate(item.fromDate, locale)} – ${formatDate(item.toDate, locale)}`;

  async function review(status: 'APPROVED' | 'REJECTED') {
    setBusy(status);
    setError(null);
    try {
      await api('PATCH', `/justifications/${item.id}/review`, { status, reviewNote: note || undefined });
      onReviewed();
    } catch (e) {
      setError(errorText(e));
      setBusy(null);
    }
  }

  return (
    <li className="rounded-[24px] bg-surface px-5 py-4 ring-1 ring-line">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-ink">
          {item.student.name} <span className="font-normal text-muted">· {item.course}</span>
        </p>
        <p className="text-sm text-muted">{range}</p>
      </div>
      <p className="mt-2 max-w-prose">{item.reason}</p>
      <p className="mt-1 text-sm text-muted">{t('just.sentBy', { name: item.submittedBy })}</p>
      {item.attachment && (
        <button onClick={() => void openFile(item.attachment!.id)} className="mt-2 text-sm font-semibold text-navy underline underline-offset-2">
          {t('just.see', { file: item.attachment.fileName })}
        </button>
      )}
      {item.status === 'PENDING' ? (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="min-w-[14rem] flex-1 text-sm">
            <span className="sr-only">{t('just.note')}</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('just.note')} className={inputClass} />
          </label>
          <Button onClick={() => void review('APPROVED')} busy={busy === 'APPROVED'} disabled={busy !== null}>
            {t('just.approve')}
          </Button>
          <Button variant="quiet" onClick={() => void review('REJECTED')} busy={busy === 'REJECTED'} disabled={busy !== null}>
            {t('just.reject')}
          </Button>
          {error && <p role="alert" className="w-full text-sm text-absent">{error}</p>}
        </div>
      ) : (
        <p className="mt-3 text-sm">
          {item.status === 'APPROVED' ? t('just.approvedBy', { name: item.reviewedBy ?? '' }) : t('just.rejectedBy', { name: item.reviewedBy ?? '' })}
          {item.reviewNote && <span className="text-muted"> — {item.reviewNote}</span>}
        </p>
      )}
    </li>
  );
}
