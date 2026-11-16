'use client';

import Link from 'next/link';
import { useI18n } from '@/lib/i18n';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-10 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-serif text-4xl leading-[0.95] font-bold tracking-[-0.03em] text-ink sm:text-6xl">{title}</h1>
        {subtitle && <p className="mt-3 max-w-2xl text-base text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
    </header>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'quiet' | 'danger'; busy?: boolean };

export function Button({ variant = 'primary', busy, className = '', children, disabled, ...props }: ButtonProps) {
  const styles = {
    primary: 'bg-gold text-night hover:bg-[#ffd97e]',
    quiet: 'bg-transparent text-ink ring-1 ring-white/20 hover:ring-sky',
    danger: 'bg-absent text-night hover:bg-[#ff9284]',
  }[variant];
  return (
    <button
      {...props}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-extrabold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function ButtonLink({ href, children, variant = 'quiet' }: { href: string; children: React.ReactNode; variant?: 'primary' | 'quiet' }) {
  const styles = variant === 'primary' ? 'bg-gold text-night hover:bg-[#ffd97e]' : 'bg-transparent text-ink ring-1 ring-white/20 hover:ring-sky';
  return (
    <Link href={href} className={`inline-flex min-h-10 items-center rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${styles}`}>
      {children}
    </Link>
  );
}

export function Loading({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <p role="status" className="py-10 text-sm text-muted">
      {label ?? t('common.loading')}
    </p>
  );
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t, errorText } = useI18n();
  const message = typeof error === 'string' ? error : errorText(error);
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-absent/15 px-5 py-3 text-sm text-ink ring-1 ring-absent/40">
      <span>{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="font-semibold text-navy underline underline-offset-2">
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}

export function Notice({ children, tone = 'ok' }: { children: React.ReactNode; tone?: 'ok' | 'error' }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-2xl px-5 py-3 text-sm text-ink ring-1 ${tone === 'ok' ? 'bg-present/15 ring-present/40' : 'bg-absent/15 ring-absent/40'}`}
    >
      {children}
    </p>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-[28px] border border-dashed border-line bg-surface/60 px-6 py-12 text-center">
      <p className="font-serif text-2xl font-bold text-ink">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-bold text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full min-h-11 rounded-xl border border-line bg-[#0b1629] px-3.5 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-sky focus:outline-none';

export function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="mb-10">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="font-serif text-2xl font-bold tracking-tight text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Tabs<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: React.ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className="mb-6 inline-flex flex-wrap gap-1 rounded-full bg-surface p-1.5 ring-1 ring-line">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={value === option.value}
          onClick={() => onChange(option.value)}
          className={`min-h-10 rounded-full px-4 py-2 text-sm transition-colors ${
            value === option.value ? 'bg-ink font-extrabold text-night' : 'font-semibold text-muted hover:text-ink'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export const panelClass = 'rounded-[28px] bg-surface p-6 ring-1 ring-line';
