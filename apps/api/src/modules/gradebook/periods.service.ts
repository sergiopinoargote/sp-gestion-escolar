import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { GradebookService } from './gradebook.service';

@Injectable()
export class PeriodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gradebook: GradebookService,
  ) {}

  /**
   * Cierra un periodo: recalcula todos los promedios, los congela y bloquea
   * notas, tareas y asistencia de esas fechas. Después recalcula la nota anual.
   */
  async close(user: AuthUser, periodId: string) {
    const period = await this.prisma.academicPeriod.findFirst({
      where: { id: periodId, academicYear: { institutionId: user.institutionId } },
      include: { academicYear: { include: { periods: { orderBy: { order: 'asc' } } } } },
    });
    if (!period) throw new AppException(404, 'PERIOD_NOT_FOUND', 'El periodo no existe.');
    if (period.isClosed) throw new AppException(409, 'ALREADY_CLOSED', `${period.name} ya está cerrado.`);

    const previousOpen = period.academicYear.periods.filter((p) => p.order < period.order && !p.isClosed);
    if (previousOpen.length > 0) {
      throw new AppException(422, 'PREVIOUS_PERIOD_OPEN', 'Primero hay que cerrar los periodos anteriores.', {
        open: previousOpen.map((p) => p.name),
      });
    }

    const engine = await this.gradebook.engineFor(user.institutionId);
    const stats = await this.gradebook.recomputeWholePeriod(engine, periodId, period.academicYearId);

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.periodGrade.updateMany({ where: { periodId }, data: { lockedAt: now } }),
      this.prisma.academicPeriod.update({ where: { id: periodId }, data: { isClosed: true, closedAt: now } }),
    ]);
    await this.gradebook.recomputeFinalsForYear(engine, period.academicYearId);

    const allClosed = period.academicYear.periods.every((p) => p.id === periodId || p.isClosed);
    return {
      id: periodId,
      name: period.name,
      isClosed: true,
      closedAt: now,
      periodGrades: stats,
      yearComplete: allClosed,
    };
  }
}
