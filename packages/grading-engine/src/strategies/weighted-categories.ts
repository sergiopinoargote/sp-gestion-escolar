import { weightedMean } from '../rounding';
import type { PeriodAverageStrategy } from '../types';

/**
 * Promedio ponderado por categorías (Ecuador: insumos + evaluación sumativa).
 * Dentro de cada categoría se promedian sus notas; luego las categorías se
 * combinan según su peso. Si una categoría con peso aún no tiene notas, se
 * reescala sobre las presentes y el resultado se marca como provisional.
 */
export const weightedCategoriesStrategy: PeriodAverageStrategy = {
  key: 'weighted-categories',

  compute(entries, config) {
    const breakdown = config.categories.map((category) => {
      const own = entries.filter((e) => e.categoryCode === category.code);
      return {
        categoryCode: category.code,
        average: weightedMean(own),
        weight: category.weight ?? 0,
        count: own.length,
      };
    });

    const present = breakdown.filter((b) => b.average !== null && b.weight > 0);
    const rawAverage = weightedMean(present.map((b) => ({ value: b.average as number, weight: b.weight })));
    const isPartial = breakdown.some((b) => b.weight > 0 && b.average === null);

    return { rawAverage, isPartial, breakdown };
  },
};
