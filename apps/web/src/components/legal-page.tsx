'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { translator, useI18n, type Lang } from '@/lib/i18n';
import { LEGAL, LEGAL_PATH, type LegalKind } from '@/lib/legal';
import { useSession } from '@/lib/session';

/** Resalta los datos pendientes del proveedor, escritos entre corchetes en los textos legales. */
function withPlaceholders(text: string) {
  return text.split(/(\[[^\]]+\])/g).map((part, i) =>
    part.startsWith('[') && part.endsWith(']') ? (
      <mark key={i} className="rounded-md bg-gold/20 px-1 text-gold">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

export function LegalPage({ kind }: { kind: LegalKind }) {
  const { lang: uiLang } = useI18n();
  const { status } = useSession();
  const [chosen, setChosen] = useState<Lang | null>(null);
  const lang = chosen ?? uiLang;
  const t = translator(lang);
  const doc = LEGAL[kind][lang];
  const other: LegalKind = kind === 'privacy' ? 'terms' : 'privacy';
  const backHref = status === 'signed-in' ? '/inicio' : '/login';

  return (
    <main lang={lang} className="min-h-screen bg-night px-4 py-8 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-3xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href={backHref} className="flex items-center gap-3 rounded-2xl focus-visible:outline-2 focus-visible:outline-gold">
            <Image src="/logo.png" alt="" width={44} height={44} className="rounded-xl" />
            <span className="text-[15px] font-bold text-ink">SP Gestión Escolar</span>
          </Link>
          <div role="group" aria-label={t('legal.language')} className="flex gap-1 rounded-full bg-surface p-1 ring-1 ring-line">
            {(['es', 'it'] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={lang === l}
                onClick={() => setChosen(l)}
                className={`min-h-9 rounded-full px-4 text-sm font-bold ${lang === l ? 'bg-ink text-night' : 'text-muted hover:text-ink'}`}
              >
                {l === 'es' ? 'Español' : 'Italiano'}
              </button>
            ))}
          </div>
        </header>

        <article className="mt-12 space-y-10 pb-16">
          <div className="space-y-5">
            <h1 className="font-serif text-5xl leading-[0.95] font-bold tracking-[-0.03em] text-ink sm:text-6xl">{doc.title}</h1>
            <p className="text-sm font-semibold text-gold">{t('legal.updated', { date: doc.updated })}</p>
            <p className="text-lg leading-relaxed text-text">{doc.intro}</p>
          </div>

          {doc.sections.map((section, si) => (
            <section key={si} className="space-y-3 border-t border-line pt-8">
              <h2 className="font-serif text-2xl font-bold text-ink">
                <span className="figures mr-3 text-gold">{si + 1}.</span>
                {section.title}
              </h2>
              {section.body.map((block, bi) =>
                typeof block === 'string' ? (
                  <p key={bi} className="leading-relaxed text-text">
                    {withPlaceholders(block)}
                  </p>
                ) : (
                  <ul key={bi} className="list-disc space-y-2 pl-5 leading-relaxed text-text marker:text-gold">
                    {block.map((item, ii) => (
                      <li key={ii}>{withPlaceholders(item)}</li>
                    ))}
                  </ul>
                ),
              )}
            </section>
          ))}

          <nav className="flex flex-wrap gap-3 border-t border-line pt-8">
            <Link
              href={LEGAL_PATH[other]}
              className="inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold text-ink ring-1 ring-white/20 hover:bg-surface"
            >
              {t(other === 'privacy' ? 'legal.privacy' : 'legal.terms')}
            </Link>
            <Link
              href={backHref}
              className="inline-flex min-h-11 items-center rounded-full bg-gold px-5 text-sm font-extrabold text-night hover:brightness-105"
            >
              {t(status === 'signed-in' ? 'legal.backApp' : 'legal.backLogin')}
            </Link>
          </nav>
        </article>
      </div>
    </main>
  );
}
