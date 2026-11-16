import type { CountryGradingConfig } from '@sge/grading-engine';

/** Forma completa de CountryConfig.config (JSON en base de datos). */
export interface CountryProfile {
  labels: Record<string, string>;
  attendance: { mode: 'DAILY' | 'PER_LESSON' };
  levels: {
    code: string;
    name: string;
    years: number;
    /** Plantilla del nombre de cada grado: {n} = año, {track} = modalidad. */
    gradeNameTemplate: string;
    tracks?: { code: string; name: string }[];
  }[];
  defaultPeriodScheme: string;
  periodSchemes: Record<string, PeriodScheme>;
  conduct: { type: 'QUALITATIVE'; codes: string[] } | { type: 'NUMERIC'; min: number; max: number };
  reportTemplate: string;
  grading: CountryGradingConfig;
}

export interface PeriodScheme {
  name: string;
  periods: {
    order: number;
    name: string;
    /** Peso en el promedio anual; sin peso = promedio simple. */
    weight?: number;
    /** Fracción del año que ocupa, para proponer fechas (por defecto, partes iguales). */
    share?: number;
  }[];
}
