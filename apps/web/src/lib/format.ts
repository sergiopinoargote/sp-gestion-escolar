export function formatGrade(value: number | null | undefined, locale: string, decimals = 2): string {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
}

export function formatDate(value: string | Date, locale: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  const date = typeof value === 'string' && value.length === 10 ? new Date(`${value}T12:00:00`) : new Date(value);
  return new Intl.DateTimeFormat(locale, options).format(date);
}

/** Fecha de hoy (AAAA-MM-DD) en la zona horaria de la institución. */
export function todayIn(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
}

export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

/**
 * Convierte la hora local de un campo datetime-local ("2026-11-20T23:59") en
 * ISO con el desfase de la zona horaria de la institución en esa fecha.
 */
export function zonedIso(local: string, timezone: string): string {
  const probe = new Date(`${local}:00Z`);
  const name = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'longOffset' })
    .formatToParts(probe)
    .find((part) => part.type === 'timeZoneName')?.value;
  const offset = name && name !== 'GMT' ? name.replace('GMT', '') : '+00:00';
  return `${local}:00${offset}`;
}
