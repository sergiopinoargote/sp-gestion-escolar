import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CountryConfigService } from '../country-config/country-config.service';
import type { ConductDto } from './dto/gradebook.dto';

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);

@Injectable()
export class ConductService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countryConfigs: CountryConfigService,
  ) {}

  /** Conducta registrada en un periodo, con la nómina del curso. */
  async list(user: AuthUser, courseId: string, periodId: string) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, academicYear: { institutionId: user.institutionId } },
      include: { academicYear: { include: { periods: true } }, courseSubjects: { select: { teacherId: true } } },
    });
    if (!course) throw new AppException(404, 'COURSE_NOT_FOUND', 'El curso no existe.');
    const isDirector = user.roles.includes('DIRECTOR') || user.roles.includes('SUPER_ADMIN');
    const teaches = course.tutorId === user.id || course.courseSubjects.some((cs) => cs.teacherId === user.id);
    if (!isDirector && !teaches) throw new AppException(403, 'FORBIDDEN', 'Solo puedes ver la conducta de tus cursos.');
    const period = course.academicYear.periods.find((p) => p.id === periodId);
    if (!period) throw invalid('INVALID_PERIOD', 'El periodo no pertenece al año lectivo de este curso.');

    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId, status: 'ACTIVE', student: { user: { deletedAt: null } } },
      include: { student: { include: { user: true } }, conductGrades: { where: { periodId } } },
      orderBy: [{ student: { user: { lastName: 'asc' } } }, { student: { user: { firstName: 'asc' } } }],
    });
    return {
      period: { id: period.id, name: period.name, isClosed: period.isClosed },
      canEdit: (isDirector || course.tutorId === user.id) && !period.isClosed,
      rows: enrollments.map((e) => ({
        enrollmentId: e.id,
        student: `${e.student.user.lastName}, ${e.student.user.firstName}`,
        score: e.conductGrades[0]?.score == null ? null : Number(e.conductGrades[0].score),
        qualitativeCode: e.conductGrades[0]?.qualitativeCode ?? null,
        comment: e.conductGrades[0]?.comment ?? null,
      })),
    };
  }

  /** Conducta del periodo. La registra el tutor del curso o el director. */
  async save(user: AuthUser, courseId: string, dto: ConductDto) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, academicYear: { institutionId: user.institutionId } },
      include: { academicYear: { include: { periods: true } } },
    });
    if (!course) throw new AppException(404, 'COURSE_NOT_FOUND', 'El curso no existe.');
    const isDirector = user.roles.includes('DIRECTOR') || user.roles.includes('SUPER_ADMIN');
    if (!isDirector && course.tutorId !== user.id) {
      throw new AppException(403, 'FORBIDDEN', 'Solo el tutor del curso o el director registran la conducta.');
    }

    const period = course.academicYear.periods.find((p) => p.id === dto.periodId);
    if (!period) throw invalid('INVALID_PERIOD', 'El periodo no pertenece al año lectivo de este curso.');
    if (period.isClosed) throw invalid('PERIOD_CLOSED', `${period.name} está cerrado.`);

    const enrollments = await this.prisma.enrollment.findMany({ where: { courseId, status: 'ACTIVE' }, select: { id: true } });
    const valid = new Set(enrollments.map((e) => e.id));
    const ids = dto.items.map((i) => i.enrollmentId);
    if (new Set(ids).size !== ids.length) throw invalid('DUPLICATE_RECORD', 'Un estudiante aparece más de una vez.');
    const foreign = ids.filter((id) => !valid.has(id));
    if (foreign.length > 0) {
      throw invalid('ENROLLMENTS_NOT_IN_COURSE', 'Hay matrículas que no pertenecen a este curso.', { enrollmentIds: foreign });
    }

    // El país decide si la conducta es numérica (voto in condotta) o cualitativa.
    const { profile } = await this.countryConfigs.profileForInstitution(user.institutionId);
    const conduct = profile.conduct;
    for (const item of dto.items) {
      if (conduct.type === 'NUMERIC') {
        if (item.score === undefined || item.qualitativeCode !== undefined) {
          throw invalid('CONDUCT_FORMAT', 'En este país la conducta es una nota numérica (score).');
        }
        if (item.score < conduct.min || item.score > conduct.max) {
          throw invalid('SCORE_OUT_OF_RANGE', `La conducta va de ${conduct.min} a ${conduct.max}.`);
        }
      } else {
        if (item.qualitativeCode === undefined || item.score !== undefined) {
          throw invalid('CONDUCT_FORMAT', 'En este país la conducta es cualitativa (qualitativeCode).');
        }
        if (!conduct.codes.includes(item.qualitativeCode.toUpperCase())) {
          throw invalid('INVALID_CONDUCT_CODE', 'Código de conducta no válido.', { available: conduct.codes });
        }
      }
    }

    await this.prisma.$transaction(
      dto.items.map((item) => {
        const data = {
          score: item.score ?? null,
          qualitativeCode: item.qualitativeCode?.toUpperCase() ?? null,
          comment: item.comment?.trim() || null,
        };
        return this.prisma.conductGrade.upsert({
          where: { enrollmentId_periodId: { enrollmentId: item.enrollmentId, periodId: period.id } },
          update: data,
          create: { enrollmentId: item.enrollmentId, periodId: period.id, ...data },
        });
      }),
    );
    return { saved: dto.items.length, period: period.name };
  }
}
