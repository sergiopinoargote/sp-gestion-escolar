import { applyRounding, weightedMean } from './rounding';
import { arithmeticMeanStrategy } from './strategies/arithmetic-mean';
import { weightedCategoriesStrategy } from './strategies/weighted-categories';
import type {
  CountryGradingConfig,
  FinalResult,
  GradeEntry,
  NormalizedEntry,
  PeriodAverageStrategy,
  PeriodInput,
  PeriodResult,
  YearOutcome,
} from './types';

// --- Registro de estrategias -------------------------------------------------

const registry = new Map<string, PeriodAverageStrategy>();

/** Solo hace falta si un país nuevo necesita una fórmula que no existe aún. */
export function registerStrategy(strategy: PeriodAverageStrategy): void {
  registry.set(strategy.key, strategy);
}

registerStrategy(weightedCategoriesStrategy);
registerStrategy(arithmeticMeanStrategy);

// --- Validación de la configuración ------------------------------------------

export function assertValidConfig(config: CountryGradingConfig): void {
  const fail = (message: string): never => {
    throw new Error(`Configuración de calificaciones inválida (${config.countryCode}): ${message}`);
  };
  const { scale, qualitativeBands, categories } = config;

  if (!registry.has(config.strategy)) fail(`estrategia desconocida "${config.strategy}"`);
  if (!(scale.min < scale.max)) fail('scale.min debe ser menor que scale.max');
  if (scale.passing < scale.min || scale.passing > scale.max) fail('scale.passing está fuera de la escala');
  if (categories.length === 0) fail('se requiere al menos una categoría');
  if (qualitativeBands.length === 0) fail('se requiere al menos una banda cualitativa');

  if (config.strategy === weightedCategoriesStrategy.key) {
    const total = categories.reduce((sum, c) => sum + (c.weight ?? 0), 0);
    if (Math.abs(total - 1) > 1e-6) fail(`los pesos de las categorías suman ${total}, deben sumar 1`);
  }
}

// --- Motor -------------------------------------------------------------------

export interface GradingEngine {
  readonly config: CountryGradingConfig;
  /** Promedio de una materia en un periodo a partir de las notas crudas. */
  periodGrade(entries: GradeEntry[]): PeriodResult;
  /** Nota anual de una materia y su estado, con recuperación opcional. */
  finalGrade(periods: PeriodInput[], supplementaryScore?: number | null): FinalResult;
  /** Promoción del estudiante considerando todas sus materias y la conducta. */
  yearOutcome(subjects: FinalResult[], conductScore?: number | null): YearOutcome;
  qualitative(score: number): string;
}

export function createGradingEngine(config: CountryGradingConfig): GradingEngine {
  assertValidConfig(config);
  const strategy = registry.get(config.strategy) as PeriodAverageStrategy;
  const { scale, final, promotion } = config;
  const bands = [...config.qualitativeBands].sort((a, b) => b.min - a.min);

  const qualitative = (score: number): string =>
    (bands.find((band) => score >= band.min) ?? bands[bands.length - 1]).code;

  const normalize = (entries: GradeEntry[]): NormalizedEntry[] =>
    entries
      .filter((e) => e.score !== null && !e.exempt && e.maxScore > 0)
      .map((e) => ({
        categoryCode: e.categoryCode,
        weight: e.weight ?? 1,
        value: Math.min(scale.max, Math.max(scale.min, ((e.score as number) / e.maxScore) * scale.max)),
      }));

  const round = (value: number) => applyRounding(value, scale.decimals, scale.rounding);

  return {
    config,
    qualitative,

    periodGrade(entries) {
      const { rawAverage, isPartial, breakdown } = strategy.compute(normalize(entries), config);
      const average = rawAverage === null ? null : round(rawAverage);
      return {
        average,
        qualitativeCode: average === null ? null : qualitative(average),
        passed: average === null ? null : average >= scale.passing,
        isPartial,
        breakdown: breakdown.map((b) => ({ ...b, average: b.average === null ? null : round(b.average) })),
      };
    },

    finalGrade(periods, supplementaryScore = null) {
      const pending: FinalResult = {
        average: null,
        supplementaryScore: null,
        finalScore: null,
        qualitativeCode: null,
        status: 'IN_PROGRESS',
      };
      if (periods.length === 0 || periods.some((p) => p.average === null)) return pending;

      const closed = periods as { average: number; weight?: number }[];
      const raw =
        final.periodAggregation === 'LAST_PERIOD'
          ? closed[closed.length - 1].average
          : weightedMean(
              closed.map((p) => ({
                value: p.average,
                weight: final.periodAggregation === 'WEIGHTED' ? (p.weight ?? 0) : 1,
              })),
            );
      if (raw === null) return pending;

      const average = applyRounding(raw, final.decimals, final.rounding);
      const result = (finalScore: number, status: FinalResult['status']): FinalResult => ({
        average,
        supplementaryScore,
        finalScore,
        qualitativeCode: qualitative(finalScore),
        status,
      });

      if (average >= scale.passing) return result(average, 'PASSED');

      const recovery = final.supplementary;
      if (!recovery || average < recovery.minAverage) return result(average, 'FAILED');
      if (supplementaryScore === null) return result(average, 'SUPPLEMENTARY');
      if (supplementaryScore < recovery.passingScore) return result(average, 'FAILED');
      return result(recovery.recordedScore ?? supplementaryScore, 'PASSED');
    },

    yearOutcome(subjects, conductScore = null) {
      const reasons: string[] = [];
      const count = (status: FinalResult['status']) => subjects.filter((s) => s.status === status).length;

      if (promotion.conductMin !== undefined && conductScore !== null && conductScore < promotion.conductMin) {
        reasons.push('conduct_below_minimum');
      }
      if (count('FAILED') > 0) reasons.push('failed_subjects');

      const inRecovery = count('SUPPLEMENTARY');
      if (promotion.maxSupplementarySubjects !== undefined && inRecovery > promotion.maxSupplementarySubjects) {
        reasons.push('too_many_supplementary_subjects');
      }

      if (reasons.length > 0) return { status: 'FAILED', reasons };
      if (count('IN_PROGRESS') > 0) return { status: 'IN_PROGRESS', reasons };
      if (inRecovery > 0) return { status: 'SUPPLEMENTARY', reasons: ['supplementary_pending'] };
      return { status: 'PASSED', reasons };
    },
  };
}

export * from './types';
export { applyRounding } from './rounding';
