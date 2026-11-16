import type { RoundingMode } from './types';

/**
 * Redondea o trunca a `decimals` cifras. Se limpia primero el ruido binario
 * (0.7 * 8.375 = 5.862499999…) para que 6.995 no se convierta en 6.99 por error.
 */
export function applyRounding(value: number, decimals: number, mode: RoundingMode): number {
  const factor = 10 ** decimals;
  const scaled = Number((value * factor).toPrecision(12));
  const result = mode === 'TRUNCATE' ? Math.trunc(scaled) : Math.round(scaled);
  return result / factor;
}

export function weightedMean(items: { value: number; weight: number }[]): number | null {
  const totalWeight = items.reduce((sum, i) => sum + i.weight, 0);
  if (totalWeight <= 0) return null;
  return items.reduce((sum, i) => sum + i.value * i.weight, 0) / totalWeight;
}
