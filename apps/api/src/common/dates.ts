import { AppException } from './app.exception';

export const DATE_ONLY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const DATE_ONLY_MESSAGE = { message: '$property debe tener el formato AAAA-MM-DD' };

export const toDateOnly = (value: Date) => value.toISOString().slice(0, 10);

/** Convierte AAAA-MM-DD a fecha UTC y rechaza fechas imposibles (2026-02-31). */
export function parseDateOnly(value: string, field: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || toDateOnly(date) !== value) {
    throw new AppException(422, 'INVALID_DATE', `La fecha de ${field} no existe: ${value}.`);
  }
  return date;
}
