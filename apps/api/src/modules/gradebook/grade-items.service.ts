import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { parseDateOnly, toDateOnly } from '../../common/dates';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService } from '../access/access.service';
import type { BulkGradesDto, CreateGradeItemDto, OverrideDto, UpdateGradeItemDto } from './dto/gradebook.dto';
import { effectiveAverage, GradebookService, toEntry } from './gradebook.service';

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);
const fullName = (user: { firstName: string; lastName: string }) => `${user.lastName}, ${user.firstName}`;
const num = (value: { toString(): string } | null) => (value === null ? null : Number(value));

@Injectable()
export class GradeItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly gradebook: GradebookService,
  ) {}

  /** Columna manual: una lección oral, un examen en papel, una nota de participación. */
  async create(user: AuthUser, courseSubjectId: string, dto: CreateGradeItemDto) {
    const courseSubject = await this.findCourseSubject(user, courseSubjectId);
    this.access.assertSubjectOwner(user, courseSubject.teacherId);

    const year = courseSubject.course.academicYear;
    const period = year.periods.find((p) => p.id === dto.periodId);
    if (!period) throw invalid('INVALID_PERIOD', 'El periodo no pertenece al año lectivo de este curso.');
    if (period.isClosed) throw invalid('PERIOD_CLOSED', `${period.name} está cerrado.`);
    if (!year.gradeCategories.some((c) => c.id === dto.categoryId)) {
      throw invalid('INVALID_CATEGORY', 'La categoría no pertenece al año lectivo de este curso.');
    }

    const item = await this.prisma.gradeItem.create({
      data: {
        courseSubjectId,
        periodId: period.id,
        categoryId: dto.categoryId,
        title: dto.title.trim(),
        maxScore: dto.maxScore,
        weight: dto.weight ?? 1,
        date: parseDateOnly(dto.date, 'la evaluación'),
      },
      include: { category: true },
    });
    return this.serializeItem(item);
  }

  async update(user: AuthUser, id: string, dto: UpdateGradeItemDto) {
    const item = await this.findItemForOwner(user, id);
    const updated = await this.prisma.gradeItem.update({
      where: { id },
      data: {
        title: dto.title?.trim(),
        weight: dto.weight,
        date: dto.date ? parseDateOnly(dto.date, 'la evaluación') : undefined,
      },
      include: { category: true },
    });
    // Cambiar el peso de una columna mueve el promedio de todos los que tienen nota en ella.
    if (dto.weight !== undefined && dto.weight !== Number(item.weight)) await this.recomputeItem(user, item);
    return this.serializeItem(updated);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const item = await this.findItemForOwner(user, id);
    if (item.assignmentId) {
      throw new AppException(409, 'LINKED_TO_ASSIGNMENT', 'Esta columna pertenece a una tarea publicada y no se elimina aparte.');
    }
    const affected = await this.prisma.grade.findMany({ where: { gradeItemId: id }, select: { enrollmentId: true } });
    await this.prisma.gradeItem.delete({ where: { id } });
    const engine = await this.gradebook.engineFor(user.institutionId);
    for (const { enrollmentId } of affected) {
      await this.gradebook.recomputePeriodGrade(engine, enrollmentId, item.courseSubjectId, item.periodId);
    }
  }

  /** Registra las notas de una columna para varios estudiantes y recalcula sus promedios. */
  async saveGrades(user: AuthUser, gradeItemId: string, dto: BulkGradesDto) {
    const item = await this.findItemForOwner(user, gradeItemId);
    const maxScore = Number(item.maxScore);

    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId: item.courseSubject.courseId, status: 'ACTIVE' },
      select: { id: true },
    });
    const valid = new Set(enrollments.map((e) => e.id));
    const ids = dto.grades.map((g) => g.enrollmentId);
    if (new Set(ids).size !== ids.length) throw invalid('DUPLICATE_RECORD', 'Un estudiante aparece más de una vez.');
    const foreign = ids.filter((id) => !valid.has(id));
    if (foreign.length > 0) {
      throw invalid('ENROLLMENTS_NOT_IN_COURSE', 'Hay matrículas que no pertenecen a este curso.', { enrollmentIds: foreign });
    }
    const tooHigh = dto.grades.filter((g) => typeof g.score === 'number' && g.score > maxScore);
    if (tooHigh.length > 0) {
      throw invalid('SCORE_OUT_OF_RANGE', `El puntaje máximo de esta columna es ${maxScore}.`, {
        enrollmentIds: tooHigh.map((g) => g.enrollmentId),
      });
    }

    await this.prisma.$transaction(
      dto.grades.map((grade) => {
        const data = {
          score: grade.score ?? null,
          isExempt: grade.isExempt ?? false,
          comment: grade.comment?.trim() || null,
          gradedById: user.id,
          gradedAt: new Date(),
        };
        return this.prisma.grade.upsert({
          where: { gradeItemId_enrollmentId: { gradeItemId, enrollmentId: grade.enrollmentId } },
          update: data,
          create: { gradeItemId, enrollmentId: grade.enrollmentId, ...data },
        });
      }),
    );

    const engine = await this.gradebook.engineFor(user.institutionId);
    const results = [];
    for (const enrollmentId of ids) {
      const result = await this.gradebook.recomputePeriodGrade(engine, enrollmentId, item.courseSubjectId, item.periodId);
      results.push({ enrollmentId, ...result });
    }
    return { saved: ids.length, periodGrades: results };
  }

  /** Matriz estudiantes × columnas de una materia en un periodo, con los promedios. */
  async view(user: AuthUser, courseSubjectId: string, periodId: string) {
    const courseSubject = await this.findCourseSubject(user, courseSubjectId);
    await this.access.courseForStaff(user, courseSubject.courseId);
    const period = courseSubject.course.academicYear.periods.find((p) => p.id === periodId);
    if (!period) throw new AppException(404, 'PERIOD_NOT_FOUND', 'El periodo no pertenece al año lectivo de este curso.');

    const [items, enrollments, periodGrades, engine] = await Promise.all([
      this.prisma.gradeItem.findMany({
        where: { courseSubjectId, periodId },
        include: { category: true, grades: { include: { gradeItem: { include: { category: true } } } } },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.enrollment.findMany({
        where: { courseId: courseSubject.courseId, status: 'ACTIVE', student: { user: { deletedAt: null } } },
        include: { student: { include: { user: true } } },
        orderBy: [{ student: { user: { lastName: 'asc' } } }, { student: { user: { firstName: 'asc' } } }],
      }),
      this.prisma.periodGrade.findMany({ where: { courseSubjectId, periodId } }),
      this.gradebook.engineFor(user.institutionId),
    ]);

    return {
      courseSubject: {
        id: courseSubject.id,
        subject: courseSubject.subject.name,
        course: `${courseSubject.course.gradeLevel.name} ${courseSubject.course.section}`,
      },
      period: { id: period.id, name: period.name, isClosed: period.isClosed },
      scale: engine.config.scale,
      columns: items.map((item) => this.serializeItem(item)),
      rows: enrollments.map((enrollment) => {
        const grades = items.flatMap((item) => item.grades.filter((g) => g.enrollmentId === enrollment.id));
        const stored = periodGrades.find((pg) => pg.enrollmentId === enrollment.id);
        const live = engine.periodGrade(grades.map(toEntry));
        return {
          enrollmentId: enrollment.id,
          studentId: enrollment.studentId,
          student: fullName(enrollment.student.user),
          scores: Object.fromEntries(grades.map((g) => [g.gradeItemId, g.isExempt ? 'EXEMPT' : num(g.score)])),
          result: {
            periodGradeId: stored?.id ?? null,
            // Con el periodo cerrado manda lo congelado; abierto, el cálculo al momento.
            average: stored?.lockedAt ? num(stored.average) : live.average,
            qualitativeCode: stored?.lockedAt ? stored.qualitativeCode : live.qualitativeCode,
            passed: live.passed,
            isPartial: stored?.lockedAt ? false : live.isPartial,
            breakdown: live.breakdown,
            overrideScore: num(stored?.overrideScore ?? null),
            overrideReason: stored?.overrideReason ?? null,
            locked: Boolean(stored?.lockedAt),
          },
        };
      }),
    };
  }

  /** Nota propuesta por el docente cuando difiere del cálculo (scrutinio). */
  async override(user: AuthUser, periodGradeId: string, dto: OverrideDto) {
    const periodGrade = await this.prisma.periodGrade.findFirst({
      where: { id: periodGradeId, courseSubject: { course: { academicYear: { institutionId: user.institutionId } } } },
      include: { courseSubject: true },
    });
    if (!periodGrade) throw new AppException(404, 'PERIOD_GRADE_NOT_FOUND', 'El promedio no existe.');
    this.access.assertSubjectOwner(user, periodGrade.courseSubject.teacherId);
    if (periodGrade.lockedAt) throw invalid('PERIOD_CLOSED', 'El periodo está cerrado.');

    const engine = await this.gradebook.engineFor(user.institutionId);
    const { scale } = engine.config;
    if (dto.score !== null) {
      if (dto.score < scale.min || dto.score > scale.max) {
        throw invalid('SCORE_OUT_OF_RANGE', `La nota debe estar entre ${scale.min} y ${scale.max}.`);
      }
      if (!dto.reason?.trim()) throw invalid('REASON_REQUIRED', 'Una nota distinta de la calculada necesita un motivo.');
    }

    const updated = await this.prisma.periodGrade.update({
      where: { id: periodGradeId },
      data: { overrideScore: dto.score, overrideReason: dto.score === null ? null : dto.reason!.trim() },
    });
    const effective = effectiveAverage(updated);
    return {
      id: updated.id,
      average: num(updated.average),
      overrideScore: num(updated.overrideScore),
      overrideReason: updated.overrideReason,
      effective,
      qualitativeCode: effective === null ? null : engine.qualitative(effective),
    };
  }

  /** Notas anuales de una materia, disponibles cuando todos los periodos están cerrados. */
  async finals(user: AuthUser, courseSubjectId: string) {
    const courseSubject = await this.findCourseSubject(user, courseSubjectId);
    await this.access.courseForStaff(user, courseSubject.courseId);
    const finals = await this.prisma.finalGrade.findMany({
      where: { courseSubjectId, enrollment: { status: 'ACTIVE' } },
      include: { enrollment: { include: { student: { include: { user: true } } } } },
    });
    return finals
      .map((final) => ({
        id: final.id,
        enrollmentId: final.enrollmentId,
        student: fullName(final.enrollment.student.user),
        average: num(final.average),
        supplementaryScore: num(final.supplementaryScore),
        finalScore: num(final.finalScore),
        qualitativeCode: final.qualitativeCode,
        status: final.status,
      }))
      .sort((a, b) => a.student.localeCompare(b.student));
  }

  /** Registra el examen de recuperación: supletorio (EC) o debito formativo (IT). */
  async setSupplementary(user: AuthUser, finalGradeId: string, score: number | null) {
    const final = await this.prisma.finalGrade.findFirst({
      where: { id: finalGradeId, courseSubject: { course: { academicYear: { institutionId: user.institutionId } } } },
      include: { courseSubject: { include: { course: true } } },
    });
    if (!final) throw new AppException(404, 'FINAL_GRADE_NOT_FOUND', 'La nota anual no existe.');
    this.access.assertSubjectOwner(user, final.courseSubject.teacherId);

    const engine = await this.gradebook.engineFor(user.institutionId);
    if (!engine.config.final.supplementary) {
      throw invalid('NO_SUPPLEMENTARY', 'Este país no contempla examen de recuperación.');
    }
    // Solo quien quedó en recuperación (o ya la rindió) puede tener esta nota.
    if (final.status !== 'SUPPLEMENTARY' && final.supplementaryScore === null) {
      throw invalid('NOT_IN_SUPPLEMENTARY', 'El estudiante no está en recuperación en esta materia.');
    }
    if (score !== null && score > engine.config.scale.max) {
      throw invalid('SCORE_OUT_OF_RANGE', `La nota máxima es ${engine.config.scale.max}.`);
    }

    const result = await this.gradebook.recomputeFinal(
      engine,
      final.enrollmentId,
      final.courseSubjectId,
      final.courseSubject.course.academicYearId,
      score,
    );
    return { id: final.id, ...result };
  }

  private async recomputeItem(user: AuthUser, item: { id: string; courseSubjectId: string; periodId: string }) {
    const affected = await this.prisma.grade.findMany({ where: { gradeItemId: item.id }, select: { enrollmentId: true } });
    const engine = await this.gradebook.engineFor(user.institutionId);
    for (const { enrollmentId } of affected) {
      await this.gradebook.recomputePeriodGrade(engine, enrollmentId, item.courseSubjectId, item.periodId);
    }
  }

  private async findCourseSubject(user: AuthUser, id: string) {
    const courseSubject = await this.prisma.courseSubject.findFirst({
      where: { id, course: { academicYear: { institutionId: user.institutionId } } },
      include: {
        subject: true,
        course: { include: { gradeLevel: true, academicYear: { include: { periods: true, gradeCategories: true } } } },
      },
    });
    if (!courseSubject) throw new AppException(404, 'COURSE_SUBJECT_NOT_FOUND', 'La materia del curso no existe.');
    return courseSubject;
  }

  private async findItemForOwner(user: AuthUser, id: string) {
    const item = await this.prisma.gradeItem.findFirst({
      where: { id, courseSubject: { course: { academicYear: { institutionId: user.institutionId } } } },
      include: { courseSubject: true, period: true },
    });
    if (!item) throw new AppException(404, 'GRADE_ITEM_NOT_FOUND', 'La columna de notas no existe.');
    this.access.assertSubjectOwner(user, item.courseSubject.teacherId);
    if (item.period.isClosed) throw invalid('PERIOD_CLOSED', `${item.period.name} está cerrado.`);
    return item;
  }

  private serializeItem(item: {
    id: string;
    title: string;
    maxScore: { toString(): string };
    weight: { toString(): string };
    date: Date;
    assignmentId: string | null;
    category: { code: string; name: string };
  }) {
    return {
      id: item.id,
      title: item.title,
      categoryCode: item.category.code,
      category: item.category.name,
      maxScore: Number(item.maxScore),
      weight: Number(item.weight),
      date: toDateOnly(item.date),
      assignmentId: item.assignmentId,
    };
  }
}
