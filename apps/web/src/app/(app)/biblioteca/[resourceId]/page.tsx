'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { PdfViewer } from '@/components/library/pdf-viewer';
import { LibraryForm } from '@/components/library/upload-form';
import { Button, ErrorNote, Loading, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { LibraryResource } from '@/lib/types';
import { useApi } from '@/lib/use-api';

export default function ReaderPage() {
  const { resourceId } = useParams<{ resourceId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { t } = useI18n();
  const { data: book, error, loading, reload, setData } = useApi<LibraryResource>(`/library/resources/${resourceId}`);
  const [link, setLink] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<unknown>(null);
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('pagina')) || 1));
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);

  // El enlace firmado dura 10 minutos: se pide al abrir y otra vez si el visor falla al leer.
  const refreshLink = useCallback(async () => {
    try {
      setLinkError(null);
      setLink((await api<{ url: string }>('POST', `/library/resources/${resourceId}/link`)).url);
    } catch (e) {
      setLinkError(e);
    }
  }, [resourceId]);

  useEffect(() => {
    void refreshLink();
  }, [refreshLink]);

  function goTo(target: number) {
    setPage(target);
    router.replace(`/biblioteca/${resourceId}?pagina=${target}`, { scroll: false });
  }

  async function archive() {
    if (!book || !window.confirm(t('lib.archiveConfirm', { title: book.title }))) return;
    setArchiving(true);
    await api('DELETE', `/library/resources/${book.id}`);
    router.push('/biblioteca');
  }

  if (loading && !book) return <Loading />;
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!book) return null;

  return (
    <>
      <Link href="/biblioteca" className="mb-4 inline-block text-sm font-bold text-sky hover:text-ink">
        ← {t('lib.back')}
      </Link>
      <PageHeader
        title={book.title}
        subtitle={[book.subject?.name, book.gradeLevel?.name, book.publisher].filter(Boolean).join(' · ')}
        actions={
          book.canEdit && !editing ? (
            <>
              <Button variant="quiet" onClick={() => setEditing(true)}>
                {t('lib.edit')}
              </Button>
              <Button variant="danger" busy={archiving} onClick={archive}>
                {t('lib.archive')}
              </Button>
            </>
          ) : undefined
        }
      />

      {editing && (
        <LibraryForm
          resource={book}
          onCancel={() => setEditing(false)}
          onDone={(saved) => {
            setData(saved);
            setEditing(false);
          }}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <nav aria-label={t('lib.unitsTitle')} className="space-y-2">
          {book.units.length === 0 && <p className="text-sm text-muted">{t('lib.noUnits')}</p>}
          {book.units.map((unit) => {
            const active = page >= unit.startPage && page <= unit.endPage;
            return (
              <button
                key={unit.number}
                type="button"
                aria-current={active || undefined}
                onClick={() => goTo(unit.startPage)}
                className={`block w-full rounded-2xl px-4 py-3 text-left transition-colors ${
                  active ? 'bg-gold text-night' : 'bg-surface text-ink ring-1 ring-line hover:ring-sky'
                }`}
              >
                <span className="block text-xs font-bold opacity-75">{t('lib.unit', { n: unit.number })}</span>
                <span className="block font-bold">{unit.title}</span>
                <span className="figures block text-xs opacity-75">{t('lib.pages', { from: unit.startPage, to: unit.endPage })}</span>
              </button>
            );
          })}
          <p className="pt-2 text-xs text-muted">{t('lib.uploadedBy', { name: book.uploadedBy.name })}</p>
        </nav>

        <div>
          {linkError !== null && <ErrorNote error={linkError} onRetry={refreshLink} />}
          {link && (
            <PdfViewer
              url={link}
              page={page}
              onPageChange={goTo}
              onError={setLinkError}
              label={t('lib.readerLabel', { title: book.title })}
            />
          )}
        </div>
      </div>
    </>
  );
}
