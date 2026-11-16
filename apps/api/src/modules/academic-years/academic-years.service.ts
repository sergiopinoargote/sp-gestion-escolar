import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/app.exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CountryConfigService } from '../country-config/country-config.service';
import type { PeriodScheme } from '../country-config/country-profile';
import type { CreateAcademicYearDto, PeriodDatesDto } from './dto/create-academic-year.dto';

const DAY = 24 * 60 * 60 * 1000;
const yearInclude = {
  periods: { orderBy: { order: 'asc' } },
  gradeCategories: { orderBy: { order: 'asc' } },
} satisfies Prisma.AcademicYearInclude;

type YearWithDetails = Prisma.AcademicYearGetPayload<{ include: typeof yearInclude }>;

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);
const toDate = (value: string) => new Date(`${value}T00:00:00.000Z`);
const toDateOnly = (value: Date) => value.toISOString().slice(0, 10);

function parseDate(value: string, field: string): Date {
  const date = toDate(value);
  // Rechaza fechas imposibles como 2026-02-31, que JavaScript desplazaría a marzo.
  if (Number.isNaN(date.getTime()) || toDateOnly(date) !== value) {
    throw invalid('INVALID_DATE', `La fecha de ${field} no existe: ${value}.`);
  }
  return date;
}

/** Reparte el año entre los periodos del esquema, contiguos y sin solaparse. */
export function splitYear(start: Date, end: Date, scheme: PeriodScheme): { order: number; start: Date; end: Date }[] {
  const totalDays = Math.round((end.getTime() - start.getTime()) / DAY) + 1;
  const shares = scheme.periods.map((p) => p.share ?? 1 / scheme.periods.length);
  const totalShare = shares.reduce((sum, share) => sum + share, 0);

  let cursor = start;
  let accumulated = 0;
  return scheme.periods.map((period, index) => {
    accumulated += shares[index] / totalShare;
    const isLast = index === scheme.periods.length - 1;
    const periodEnd = isLast ? end : new Date(start.getTime() + (Math.round(totalDays * accumulated) - 1) * DAY);
    const result = { order: period.order, start: cursor, end: periodEnd };
    cursor = new Date(periodEnd.getTime() + DAY);
    return result;
  });
}

@Injectable()
export class AcademicYearsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countryConfigs: CountryConfigService,
  ) {}

  async create(institutionId: string, dto: CreateAcademicYearDto) {
    const { profile } = await this.countryConfigs.profileForInstitution(institutionId);

    const schemeKey = dto.periodScheme ?? profile.defaultPeriodScheme;
    const scheme = profile.periodSchemes[schemeKey];
    if (!scheme) {
      throw invalid('INVALID_PERIOD_SCHEME', `El esquema de periodos "${schemeKey}" no existe para este país.`, {
        available: Object.keys(profile.periodSchemes),
      });
    }

    const start = parseDate(dto.startDate, 'inicio');
    const end = parseDate(dto.endDate, 'fin');
    if (start >= end) throw invalid('INVALID_DATE_RANGE', 'La fecha de inicio debe ser anterior a la de fin.');

    const dates = dto.periods
      ? this.validatePeriods(dto.periods, scheme, start, end)
      : splitYear(start, end, scheme);

    const year = await this.prisma.$transaction(async (tx) => {
      if (dto.isCurrent) {
        await tx.academicYear.updateMany({ where: { institutionId, isCurrent: true }, data: { isCurrent: false } });
      }
      return tx.academicYear.create({
        data: {
          institutionId,
          name: dto.name.trim(),
          periodScheme: schemeKey,
          startDate: start,
          endDate: end,
          isCurrent: dto.isCurrent ?? false,
          periods: {
            create: scheme.periods.map((period) => {
              const range = dates.find((d) => d.order === period.order)!;
              return {
                order: period.order,
                name: period.name,
                weight: period.weight ?? null,
                startDate: range.start,
                endDate: range.end,
              };
            }),
          },
          // Las categorías de evaluación salen del perfil del país, no del cliente.
          gradeCategories: {
            create: profile.grading.categories.map((category, index) => ({
              code: category.code,
              name: category.name,
              kind: category.kind ?? 'FORMATIVE',
              weight: category.weight ?? null,
              order: index + 1,
            })),
          },
        },
        include: yearInclude,
      });
    });

    return this.serialize(year);
  }

  async list(institutionId: string) {
    const years = await this.prisma.academicYear.findMany({
      where: { institutionId },
      orderBy: { startDate: 'desc' },
      include: yearInclude,
    });
    return years.map((year) => this.serialize(year));
  }

  async get(institutionId: string, id: string) {
    return this.serialize(await this.findOwned(institutionId, id));
  }

  async remove(institutionId: string, id: string): Promise<void> {
    await this.findOwned(institutionId, id);
    const courses = await this.prisma.course.count({ where: { academicYearId: id } });
    if (courses > 0) {
      throw new AppException(409, 'YEAR_HAS_COURSES', 'No se puede eliminar un año lectivo que ya tiene cursos.', {
        courses,
      });
    }
    await this.prisma.academicYear.delete({ where: { id } });
  }

  /** Filtra siempre por institución: un id de otra escuela se trata como inexistente. */
  private async findOwned(institutionId: string, id: string): Promise<YearWithDetails> {
    const year = await this.prisma.academicYear.findFirst({ where: { id, institutionId }, include: yearInclude });
    if (!year) throw new AppException(404, 'ACADEMIC_YEAR_NOT_FOUND', 'El año lectivo no existe.');
    return year;
  }

  private validatePeriods(periods: PeriodDatesDto[], scheme: PeriodScheme, yearStart: Date, yearEnd: Date) {
    const expected = scheme.periods.map((p) => p.order).sort((a, b) => a - b);
    const received = periods.map((p) => p.order).sort((a, b) => a - b);
    if (expected.join() !== received.join()) {
      throw invalid('INVALID_PERIODS', `El esquema "${scheme.name}" requiere ${expected.length} periodos.`, {
        expectedOrders: expected,
      });
    }

    const ranges = [...periods]
      .sort((a, b) => a.order - b.order)
      .map((p) => ({
        order: p.order,
        start: parseDate(p.startDate, `inicio del periodo ${p.order}`),
        end: parseDate(p.endDate, `fin del periodo ${p.order}`),
      }));

    ranges.forEach((range, index) => {
      if (range.start >= range.end) {
        throw invalid('INVALID_PERIODS', `El periodo ${range.order} termina antes de empezar.`);
      }
      if (range.start < yearStart || range.end > yearEnd) {
        throw invalid('INVALID_PERIODS', `El periodo ${range.order} queda fuera del año lectivo.`);
      }
      if (index > 0 && range.start <= ranges[index - 1].end) {
        throw invalid('INVALID_PERIODS', `El periodo ${range.order} se solapa con el anterior.`);
      }
    });
    return ranges;
  }

  private serialize(year: YearWithDetails) {
    return {
      id: year.id,
      name: year.name,
      periodScheme: year.periodScheme,
      startDate: toDateOnly(year.startDate),
      endDate: toDateOnly(year.endDate),
      isCurrent: year.isCurrent,
      isClosed: year.isClosed,
      periods: year.periods.map((period) => ({
        id: period.id,
        order: period.order,
        name: period.name,
        weight: period.weight === null ? null : Number(period.weight),
        startDate: toDateOnly(period.startDate),
        endDate: toDateOnly(period.endDate),
        isClosed: period.isClosed,
      })),
      gradeCategories: year.gradeCategories.map((category) => ({
        id: category.id,
        code: category.code,
        name: category.name,
        kind: category.kind,
        weight: category.weight === null ? null : Number(category.weight),
      })),
    };
  }
}
