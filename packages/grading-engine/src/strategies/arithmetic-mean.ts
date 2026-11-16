import { weightedMean } from '../rounding';
import type { PeriodAverageStrategy } from '../types';

/**
 * Media de todas las notas del periodo (Italia: scritto, orale, pratico).
 * Las categorías solo clasifican; no pesan. Cada nota puede llevar su propio
 * peso (p. ej. una verifica que vale doble), que por defecto es 1.
 */
export const arithmeticMeanStrategy: PeriodAverageStrategy = {
  key: 'arithmetic-mean',

  compute(entries, config) {
    const breakdown = config.categories.map((category) => {
      const own = entries.filter((e) => e.categoryCode === category.code);
      return { categoryCode: category.code, average: weightedMean(own), weight: null, count: own.length };
    });

    return { rawAverage: weightedMean(entries), isPartial: false, breakdown };
  },
};
