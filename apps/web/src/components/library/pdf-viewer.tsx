'use client';

import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

/**
 * Muestra una página del PDF con pdf.js. Se usa en lugar del visor del navegador porque
 * los visores integrados no existen en algunos navegadores ni respetan "#page" en el celular.
 * pdf.js pide el archivo por rangos, así que un libro grande no se descarga entero para ver una página.
 */
export function PdfViewer({
  url,
  page,
  onPageChange,
  onError,
  label,
}: {
  url: string;
  page: number;
  onPageChange: (page: number) => void;
  onError: (error: unknown) => void;
  label: string;
}) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [width, setWidth] = useState(0);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
        loaded = await pdfjs.getDocument({ url }).promise;
        if (cancelled) void loaded.destroy();
        else setDoc(loaded);
      } catch (e) {
        if (!cancelled) onError(e);
      }
    })();
    return () => {
      cancelled = true;
      void loaded?.destroy();
    };
    // onError cambia en cada render del padre; solo se recarga cuando cambia el archivo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const total = doc?.numPages ?? 0;
  const current = total ? Math.min(Math.max(page, 1), total) : page;

  useEffect(() => {
    if (!doc || !width || !canvasRef.current) return;
    let task: RenderTask | null = null;
    let cancelled = false;
    setRendering(true);
    (async () => {
      try {
        const pdfPage = await doc.getPage(current);
        if (cancelled) return;
        const base = pdfPage.getViewport({ scale: 1 });
        const ratio = window.devicePixelRatio || 1;
        const viewport = pdfPage.getViewport({ scale: (width / base.width) * ratio });
        const canvas = canvasRef.current as HTMLCanvasElement;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${viewport.height / ratio}px`;
        task = pdfPage.render({ canvasContext: canvas.getContext('2d') as CanvasRenderingContext2D, viewport });
        await task.promise;
        if (!cancelled) setRendering(false);
      } catch (e) {
        if (!cancelled && (e as { name?: string }).name !== 'RenderingCancelledException') onError(e);
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, current, width, onError]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="quiet" disabled={!doc || current <= 1} onClick={() => onPageChange(current - 1)}>
          ← {t('lib.prevPage')}
        </Button>
        <span className="figures text-sm font-bold text-text" aria-live="polite">
          {total ? t('lib.pageOf', { n: current, total }) : t('common.loading')}
        </span>
        <Button variant="quiet" disabled={!doc || current >= total} onClick={() => onPageChange(current + 1)}>
          {t('lib.nextPage')} →
        </Button>
      </div>
      <div ref={boxRef} className="relative overflow-hidden rounded-[24px] bg-white ring-1 ring-line">
        <canvas ref={canvasRef} role="img" aria-label={`${label} · ${t('lib.pageOf', { n: current, total })}`} className="block" />
        {rendering && <div className="absolute inset-0 animate-pulse bg-white/60" aria-hidden />}
      </div>
    </div>
  );
}
