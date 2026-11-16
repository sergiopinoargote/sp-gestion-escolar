import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  applyRounding,
  createGradingEngine,
  type FinalResult,
  type GradeEntry,
  type GradingEngine,
  type PeriodResult,
} from '@sge/grading-engine';
import { MemoryCache } from '../../infrastructure/cache/memory-cache';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CountryConfigService, institutionKey, REFERENCE_TTL_MS } from '../country-config/country-config.service';

const CHUNK = 100;
const num = (value: Prisma.Decimal | null) => (value === null ? null : Number(value));

type GradeWithItem = Prisma.GradeGetPayload<{ include: { gradeItem: { include: { category: true } } } }>;

export const toEntry = (grade: GradeWithItem): GradeEntry => ({
  score: num(grade.score),
  maxScore: Number(grade.gradeItem.maxScore),
  weight: Number(grade.gradeItem.weight),
  categoryCode: grade.gradeItem.category.code,
  exempt: grade.isExempt,
});

/** Nota que cuenta de un periodo: la propuesta por el docente si existe, si no la calculada. */
export const effectiveAverage = (pg: { average: Prisma.Decimal | null; overrideScore: Prisma.Decimal | null }) =>
  num(pg.overrideScore) ?? num(pg.average);

/** Puente entre las notas guardadas y el motor de calificaciones del país. */
@Injectable()
export class GradebookService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countryConfigs: CountryConfigService,
    private readonly cache: MemoryCache,
  ) {}

  async engineFor(institutionId: string): Promise<GradingEngine> {
    // El motor depende solo del perfil: se guarda junto a él y se invalida con él.
    return this.cache.getOrLoad(`${institutionKey(institutionId)}engine`, REFERENCE_TTL_MS, async () => {
      const { profile } = await this.countryConfigs.profileForInstitution(institutionId);
      return createGradingEngine(profile.grading);
    });
  }

  /** Lleva un puntaje (p. ej. 17/20) a la escala del país (8,50 sobre 10). */
  normalize(engine: GradingEngine, score: number, maxScore: number): number {
    const { scale } = engine.config;
    const value = Math.min(scale.max, Math.max(scale.min, (score / maxScore) * scale.max));
    return applyRounding(value, scale.decimals, scale.rounding);
  }

  /**
   * Recalcula y guarda el promedio de un estudiante en una materia y periodo.
   * Si el periodo ya está congelado, devuelve lo guardado sin tocarlo.
   */
  async recomputePeriodGrade(
    engine: GradingEngine,
    enrollmentId: string,
    courseSubjectId: string,
    periodId: string,
  ): Promise<Pick<PeriodResult, 'average' | 'qualitativeCode' | 'isPartial'>> {
    const key = { enrollmentId_courseSubjectId_periodId: { enrollmentId, courseSubjectId, periodId } };
    const existing = await this.prisma.periodGrade.findUnique({ where: key });
    if (existing?.lockedAt) {
      return { average: num(existing.average), qualitativeCode: existing.qualitativeCode, isPartial: false };
    }

    const grades = await this.prisma.grade.findMany({
      where: { enrollmentId, gradeItem: { courseSubjectId, periodId } },
      include: { gradeItem: { include: { category: true } } },
    });
    const result = engine.periodGrade(grades.map(toEntry));
    const data = this.periodData(result);
    await this.prisma.periodGrade.upsert({
      where: key,
      update: data,
      create: { enrollmentId, courseSubjectId, periodId, ...data },
    });
    return { average: result.average, qualitativeCode: result.qualitativeCode, isPartial: result.isPartial };
  }

  /**
   * Recalcula de una vez todos los promedios de un periodo (todas las materias
   * y estudiantes del año). Devuelve cuántos quedaron sin nota o incompletos.
   */
  async recomputeWholePeriod(engine: GradingEngine, periodId: string, academicYearId: string) {
    const [courses, grades] = await Promise.all([
      this.prisma.course.findMany({
        where: { academicYearId },
        select: {
          courseSubjects: { select: { id: true } },
          enrollments: { where: { status: 'ACTIVE' }, select: { id: true } },
        },
      }),
      this.prisma.grade.findMany({
        where: { gradeItem: { periodId } },
        include: { gradeItem: { include: { category: true } } },
      }),
    ]);

    const byPair = new Map<string, GradeEntry[]>();
    for (const grade of grades) {
      const key = `${grade.enrollmentId}|${grade.gradeItem.courseSubjectId}`;
      byPair.set(key, [...(byPair.get(key) ?? []), toEntry(grade)]);
    }

    let withoutAverage = 0;
    let partial = 0;
    const operations: Prisma.PrismaPromise<unknown>[] = [];
    for (const course of courses) {
      for (const { id: courseSubjectId } of course.courseSubjects) {
        for (const { id: enrollmentId } of course.enrollments) {
          const result = engine.periodGrade(byPair.get(`${enrollmentId}|${courseSubjectId}`) ?? []);
          if (result.average === null) withoutAverage += 1;
          else if (result.isPartial) partial += 1;
          const data = this.periodData(result);
          operations.push(
            this.prisma.periodGrade.upsert({
              where: { enrollmentId_courseSubjectId_periodId: { enrollmentId, courseSubjectId, periodId } },
              update: data,
              create: { enrollmentId, courseSubjectId, periodId, ...data },
            }),
          );
        }
      }
    }
    await this.runInChunks(operations);
    return { total: operations.length, withoutAverage, partial };
  }

  /**
   * Recalcula la nota anual de todas las materias de un año lectivo. Solo
   * cuentan los periodos cerrados: mientras falte uno, el estado es IN_PROGRESS.
   */
  async recomputeFinalsForYear(engine: GradingEngine, academicYearId: string): Promise<void> {
    const [periods, courses, periodGrades, finals] = await Promise.all([
      this.prisma.academicPeriod.findMany({ where: { academicYearId }, orderBy: { order: 'asc' } }),
      this.prisma.course.findMany({
        where: { academicYearId },
        select: {
          courseSubjects: { select: { id: true } },
          enrollments: { where: { status: 'ACTIVE' }, select: { id: true } },
        },
      }),
      this.prisma.periodGrade.findMany({ where: { period: { academicYearId } } }),
      this.prisma.finalGrade.findMany({ where: { courseSubject: { course: { academicYearId } } } }),
    ]);

    const gradeOf = new Map(periodGrades.map((pg) => [`${pg.enrollmentId}|${pg.courseSubjectId}|${pg.periodId}`, pg]));
    const finalOf = new Map(finals.map((f) => [`${f.enrollmentId}|${f.courseSubjectId}`, f]));

    const operations: Prisma.PrismaPromise<unknown>[] = [];
    for (const course of courses) {
      for (const { id: courseSubjectId } of course.courseSubjects) {
        for (const { id: enrollmentId } of course.enrollments) {
          const inputs = periods.map((period) => {
            const pg = gradeOf.get(`${enrollmentId}|${courseSubjectId}|${period.id}`);
            return { average: period.isClosed && pg ? effectiveAverage(pg) : null, weight: num(period.weight) ?? undefined };
          });
          const supplementary = num(finalOf.get(`${enrollmentId}|${courseSubjectId}`)?.supplementaryScore ?? null);
          const data = this.finalData(engine.finalGrade(inputs, supplementary));
          operations.push(
            this.prisma.finalGrade.upsert({
              where: { enrollmentId_courseSubjectId: { enrollmentId, courseSubjectId } },
              update: data,
              create: { enrollmentId, courseSubjectId, ...data },
            }),
          );
        }
      }
    }
    await this.runInChunks(operations);
  }

  /** Recalcula una sola nota anual, por ejemplo al registrar el examen de recuperación. */
  async recomputeFinal(
    engine: GradingEngine,
    enrollmentId: string,
    courseSubjectId: string,
    academicYearId: string,
    supplementaryScore: number | null,
  ): Promise<FinalResult> {
    const [periods, periodGrades] = await Promise.all([
      this.prisma.academicPeriod.findMany({ where: { academicYearId }, orderBy: { order: 'asc' } }),
      this.prisma.periodGrade.findMany({ where: { enrollmentId, courseSubjectId } }),
    ]);
    const inputs = periods.map((period) => {
      const pg = periodGrades.find((g) => g.periodId === period.id);
      return { average: period.isClosed && pg ? effectiveAverage(pg) : null, weight: num(period.weight) ?? undefined };
    });
    const result = engine.finalGrade(inputs, supplementaryScore);
    const data = this.finalData(result);
    await this.prisma.finalGrade.upsert({
      where: { enrollmentId_courseSubjectId: { enrollmentId, courseSubjectId } },
      update: data,
      create: { enrollmentId, courseSubjectId, ...data },
    });
    return result;
  }

  private periodData(result: PeriodResult) {
    return {
      average: result.average,
      qualitativeCode: result.qualitativeCode,
      breakdown: result.breakdown as unknown as Prisma.InputJsonValue,
      computedAt: new Date(),
    };
  }

  private finalData(result: FinalResult) {
    return {
      average: result.average,
      supplementaryScore: result.supplementaryScore,
      finalScore: result.finalScore,
      qualitativeCode: result.qualitativeCode,
      status: result.status,
      computedAt: new Date(),
    };
  }

  private async runInChunks(operations: Prisma.PrismaPromise<unknown>[]): Promise<void> {
    for (let i = 0; i < operations.length; i += CHUNK) {
      await this.prisma.$transaction(operations.slice(i, i + CHUNK));
    }
  }
}
