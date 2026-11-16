'use client';

import Link from 'next/link';
import { useI18n } from '@/lib/i18n';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink sm:text-[2.125rem]">{title}</h1>
        {subtitle && <p className="mt-1.5 text-[0.95rem] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
    </header>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'quiet' | 'danger'; busy?: boolean };

export function Button({ variant = 'primary', busy, className = '', children, disabled, ...props }: ButtonProps) {
  const styles = {
    primary: 'bg-navy text-white hover:bg-ink',
    quiet: 'bg-white text-ink ring-1 ring-line hover:ring-navy-soft',
    danger: 'bg-absent text-white hover:bg-[#963831]',
  }[variant];
  return (
    <button
      {...props}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function ButtonLink({ href, children, variant = 'quiet' }: { href: string; children: React.ReactNode; variant?: 'primary' | 'quiet' }) {
  const styles = variant === 'primary' ? 'bg-navy text-white hover:bg-ink' : 'bg-white text-ink ring-1 ring-line hover:ring-navy-soft';
  return (
    <Link href={href} className={`inline-flex items-center rounded-md px-3.5 py-1.5 text-sm font-semibold transition-colors ${styles}`}>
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
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border-l-4 border-absent bg-white px-4 py-3 text-sm">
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
      className={`rounded-md border-l-4 bg-white px-4 py-2.5 text-sm ${tone === 'ok' ? 'border-present' : 'border-absent'}`}
    >
      {children}
    </p>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line bg-white/60 px-6 py-10 text-center">
      <p className="font-serif text-lg text-ink">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-text placeholder:text-muted/70 focus:border-navy-soft focus:outline-none';

export function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="mb-10">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="font-serif text-xl font-semibold text-ink">{title}</h2>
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
    <div role="tablist" aria-label={label} className="mb-6 flex flex-wrap gap-1 border-b border-line">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={value === option.value}
          onClick={() => onChange(option.value)}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
            value === option.value ? 'border-navy text-ink' : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export const panelClass = 'rounded-lg bg-white p-5 ring-1 ring-line';
