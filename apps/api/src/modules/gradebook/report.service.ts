import { Injectable } from '@nestjs/common';
import { applyRounding, type FinalResult } from '@sge/grading-engine';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { toDateOnly } from '../../common/dates';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { effectiveAverage, GradebookService } from './gradebook.service';

const num = (value: { toString(): string } | null) => (value === null ? null : Number(value));
const fullName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;

/** Boletín en tiempo real: notas por periodo y materia, conducta, asistencia y estado anual. */
@Injectable()
export class ReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly gradebook: GradebookService,
  ) {}

  async forStudent(user: AuthUser, studentId: string, academicYearId?: string) {
    const { student } = await this.access.studentFor(user, studentId);

    const enrollment = await this.prisma.enrollment.findFirst({
      where: {
        studentId,
        course: { academicYear: academicYearId ? { id: academicYearId } : { isCurrent: true } },
      },
      orderBy: { enrolledAt: 'desc' },
      include: {
        course: {
          include: {
            gradeLevel: true,
            academicYear: { include: { periods: { orderBy: { order: 'asc' } } } },
            courseSubjects: { include: { subject: true, teacher: true }, orderBy: { subject: { name: 'asc' } } },
          },
        },
      },
    });
    if (!enrollment) throw new AppException(404, 'NO_ENROLLMENT', 'El estudiante no tiene matrícula en ese año lectivo.');

    const { course } = enrollment;
    const periods = course.academicYear.periods;
    const [periodGrades, finals, conduct, attendance, engine] = await Promise.all([
      this.prisma.periodGrade.findMany({ where: { enrollmentId: enrollment.id } }),
      this.prisma.finalGrade.findMany({ where: { enrollmentId: enrollment.id } }),
      this.prisma.conductGrade.findMany({ where: { enrollmentId: enrollment.id } }),
      this.prisma.attendance.groupBy({ by: ['status'], where: { enrollmentId: enrollment.id }, _count: true }),
      this.gradebook.engineFor(user.institutionId),
    ]);
    const { scale } = engine.config;

    const subjects = course.courseSubjects.map((cs) => {
      const final = finals.find((f) => f.courseSubjectId === cs.id);
      return {
        subject: cs.subject.name,
        teacher: fullName(cs.teacher),
        periods: periods.map((period) => {
          const pg = periodGrades.find((g) => g.courseSubjectId === cs.id && g.periodId === period.id);
          const average = pg ? effectiveAverage(pg) : null;
          return {
            name: period.name,
            average,
            qualitativeCode: average === null ? null : engine.qualitative(average),
            locked: Boolean(pg?.lockedAt),
          };
        }),
        final: {
          average: num(final?.average ?? null),
          supplementaryScore: num(final?.supplementaryScore ?? null),
          finalScore: num(final?.finalScore ?? null),
          qualitativeCode: final?.qualitativeCode ?? null,
          status: final?.status ?? 'IN_PROGRESS',
        },
      };
    });

    // Promedio general: media de las notas de materia disponibles (anual si existe, si no la del último periodo con nota).
    const subjectScores = subjects
      .map((s) => s.final.finalScore ?? [...s.periods].reverse().find((p) => p.average !== null)?.average ?? null)
      .filter((value): value is number => value !== null);
    const overallAverage =
      subjectScores.length === 0
        ? null
        : applyRounding(subjectScores.reduce((a, b) => a + b, 0) / subjectScores.length, scale.decimals, scale.rounding);

    const lastConduct = [...periods].reverse().map((p) => conduct.find((c) => c.periodId === p.id)).find(Boolean);
    const outcome = engine.yearOutcome(
      subjects.map((s) => ({ ...s.final, status: s.final.status }) as FinalResult),
      num(lastConduct?.score ?? null),
    );

    const counts = Object.fromEntries(attendance.map((a) => [a.status, a._count])) as Record<string, number>;
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const attended = (counts.PRESENT ?? 0) + (counts.LATE ?? 0) + (counts.EARLY_EXIT ?? 0);

    return {
      student: { id: student.id, name: fullName(student.user), course: `${course.gradeLevel.name} ${course.section}` },
      academicYear: {
        id: course.academicYear.id,
        name: course.academicYear.name,
        startDate: toDateOnly(course.academicYear.startDate),
        endDate: toDateOnly(course.academicYear.endDate),
      },
      scale: { min: scale.min, max: scale.max, passing: scale.passing },
      subjects,
      conduct: periods.map((period) => {
        const c = conduct.find((g) => g.periodId === period.id);
        return { period: period.name, score: num(c?.score ?? null), qualitativeCode: c?.qualitativeCode ?? null, comment: c?.comment ?? null };
      }),
      attendance: {
        absences: counts.ABSENT ?? 0,
        justified: counts.JUSTIFIED ?? 0,
        late: counts.LATE ?? 0,
        total,
        rate: total === 0 ? null : Math.round((attended / total) * 1000) / 1000,
      },
      overall: { average: overallAverage, status: outcome.status, reasons: outcome.reasons },
    };
  }
}
