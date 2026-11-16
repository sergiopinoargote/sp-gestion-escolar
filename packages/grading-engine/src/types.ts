// Tipos del motor de calificaciones. Sin dependencias: se usa igual en el
// backend (cálculo oficial) y en el frontend (vista previa del gradebook).

export type RoundingMode = 'HALF_UP' | 'TRUNCATE';
export type FinalStatus = 'PASSED' | 'FAILED' | 'SUPPLEMENTARY' | 'IN_PROGRESS';

/** Forma del bloque `grading` dentro de CountryConfig.config (JSON en BD). */
export interface CountryGradingConfig {
  countryCode: string;
  /** Clave de la estrategia de promedio de periodo registrada en el motor. */
  strategy: string;
  scale: {
    min: number;
    max: number;
    passing: number;
    decimals: number;
    rounding: RoundingMode;
  };
  /** Equivalencias cualitativas; cada banda aplica desde `min` hacia arriba. */
  qualitativeBands: { code: string; label: string; min: number }[];
  /** Categorías de evaluación. `weight` solo lo usan estrategias ponderadas. */
  categories: { code: string; name: string; weight?: number; kind?: 'FORMATIVE' | 'SUMMATIVE' }[];
  final: {
    /** Cómo se combinan los periodos en la nota anual de la materia. */
    periodAggregation: 'MEAN' | 'WEIGHTED' | 'LAST_PERIOD';
    decimals: number;
    rounding: RoundingMode;
    /** Recuperación: supletorio (EC) · giudizio sospeso (IT). Opcional. */
    supplementary?: {
      /** Promedio mínimo para tener derecho a recuperación. */
      minAverage: number;
      passingScore: number;
      /** Nota que queda registrada al aprobar; si falta, la del examen. */
      recordedScore?: number;
    };
  };
  promotion: {
    /** Nota mínima de conducta para ser promovido (IT). */
    conductMin?: number;
    /** Máximo de materias en recuperación antes de reprobar el año. */
    maxSupplementarySubjects?: number;
  };
}

/** Una nota cruda del gradebook (fila de `Grade` + su `GradeItem`). */
export interface GradeEntry {
  score: number | null; // null = aún sin calificar
  maxScore: number; // se normaliza a la escala del país
  categoryCode: string;
  weight?: number; // peso de la columna dentro de su categoría (def. 1)
  exempt?: boolean; // exonerado: no cuenta
}

export interface PeriodResult {
  average: number | null; // null = sin notas todavía
  qualitativeCode: string | null;
  passed: boolean | null;
  /** true si faltan categorías con peso y el promedio es provisional. */
  isPartial: boolean;
  breakdown: { categoryCode: string; average: number | null; weight: number | null; count: number }[];
}

export interface PeriodInput {
  average: number | null;
  weight?: number; // solo para periodAggregation = 'WEIGHTED'
}

export interface FinalResult {
  average: number | null;
  supplementaryScore: number | null;
  finalScore: number | null;
  qualitativeCode: string | null;
  status: FinalStatus;
}

export interface YearOutcome {
  status: FinalStatus;
  reasons: string[]; // claves i18n, p. ej. "conduct_below_minimum"
}

/**
 * Patrón Strategy: cada estrategia resuelve UNA cosa, el promedio de periodo
 * de una materia. Todo lo demás (redondeo, bandas, recuperación, promoción)
 * es común y se rige por la configuración.
 */
export interface PeriodAverageStrategy {
  readonly key: string;
  /** Devuelve el promedio sin redondear, en la escala del país. */
  compute(
    entries: NormalizedEntry[],
    config: CountryGradingConfig,
  ): Pick<PeriodResult, 'isPartial' | 'breakdown'> & { rawAverage: number | null };
}

/** Nota ya normalizada a la escala del país. */
export interface NormalizedEntry {
  value: number;
  categoryCode: string;
  weight: number;
}
