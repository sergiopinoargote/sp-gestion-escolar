import { Injectable } from '@nestjs/common';
import type { AttendanceStatus } from '@prisma/client';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { parseDateOnly, toDateOnly } from '../../common/dates';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { CountryConfigService } from '../country-config/country-config.service';
import type { BulkAttendanceDto, SignLessonDto } from './dto/attendance.dto';

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);
const fullName = (user: { firstName: string; lastName: string }) => `${user.lastName}, ${user.firstName}`;
const emptySummary = (): Record<AttendanceStatus, number> => ({
  PRESENT: 0,
  ABSENT: 0,
  LATE: 0,
  EARLY_EXIT: 0,
  JUSTIFIED: 0,
});

interface YearWindow {
  startDate: Date;
  endDate: Date;
  periods: { startDate: Date; endDate: Date; isClosed: boolean; name: string }[];
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly countryConfigs: CountryConfigService,
  ) {}

  /** Firma de una hora de clase por el docente que la dicta (Registro Elettronico). */
  async signLesson(user: AuthUser, courseSubjectId: string, dto: SignLessonDto) {
    const courseSubject = await this.prisma.courseSubject.findFirst({
      where: { id: courseSubjectId, course: { academicYear: { institutionId: user.institutionId } } },
      include: { subject: true, course: { include: { academicYear: { include: { periods: true } } } } },
    });
    if (!courseSubject) throw new AppException(404, 'COURSE_SUBJECT_NOT_FOUND', 'La materia del curso no existe.');
    if (courseSubject.teacherId !== user.id) {
      throw new AppException(403, 'FORBIDDEN', 'Solo el docente de la materia puede firmar la clase.');
    }

    const { countryConfig } = await this.countryConfigs.profileForInstitution(user.institutionId);
    const date = parseDateOnly(dto.date, 'la clase');
    this.assertDateOpen(courseSubject.course.academicYear, date, countryConfig.timezone);

    const session = await this.prisma.lessonSession.create({
      data: {
        courseSubjectId,
        date,
        hourIndex: dto.hourIndex,
        topic: dto.topic?.trim() || null,
        homeworkNote: dto.homeworkNote?.trim() || null,
        signedById: user.id,
        signedAt: new Date(),
      },
    });
    return {
      id: session.id,
      courseSubjectId,
      subject: courseSubject.subject.name,
      date: dto.date,
      hourIndex: session.hourIndex,
      topic: session.topic,
      homeworkNote: session.homeworkNote,
      signedById: user.id,
      signedAt: session.signedAt,
    };
  }

  /**
   * Guarda la hoja de asistencia completa de un día (o de una hora de clase).
   * Repetir la llamada corrige la hoja; nunca duplica registros.
   */
  async saveBulk(user: AuthUser, dto: BulkAttendanceDto) {
    const course = await this.access.courseForStaff(user, dto.courseId);
    const { profile, countryConfig } = await this.countryConfigs.profileForInstitution(user.institutionId);
    const date = parseDateOnly(dto.date, 'asistencia');
    this.assertDateOpen(course.academicYear, date, countryConfig.timezone);

    const lessonSessionId = await this.resolveSession(user, course.id, dto, profile.attendance.mode);

    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId: course.id, status: 'ACTIVE' },
      select: { id: true },
    });
    const enrollmentIds = enrollments.map((e) => e.id);

    const inputs = new Map(dto.records.map((record) => [record.enrollmentId, record]));
    if (inputs.size !== dto.records.length) throw invalid('DUPLICATE_RECORD', 'Un estudiante aparece más de una vez.');
    const foreign = dto.records.filter((r) => !enrollmentIds.includes(r.enrollmentId)).map((r) => r.enrollmentId);
    if (foreign.length > 0) {
      throw invalid('ENROLLMENTS_NOT_IN_COURSE', 'Hay matrículas que no pertenecen a este curso.', { enrollmentIds: foreign });
    }
    if (dto.records.some((r) => r.minutesLate !== undefined && r.status !== 'LATE')) {
      throw invalid('MINUTES_LATE_NOT_ALLOWED', 'Los minutos de atraso solo aplican al estado LATE.');
    }

    const [existing, approved] = await Promise.all([
      this.prisma.attendance.findMany({ where: { enrollmentId: { in: enrollmentIds }, date, lessonSessionId } }),
      this.prisma.absenceJustification.findMany({
        where: { enrollmentId: { in: enrollmentIds }, status: 'APPROVED', fromDate: { lte: date }, toDate: { gte: date } },
        select: { id: true, enrollmentId: true },
      }),
    ]);

    const summary = emptySummary();
    const rows = enrollmentIds.map((enrollmentId) => {
      const input = inputs.get(enrollmentId);
      let status: AttendanceStatus = input?.status ?? 'PRESENT';
      // Una ausencia o atraso cubierto por un justificativo ya aprobado nace justificado.
      const justification = approved.find((j) => j.enrollmentId === enrollmentId);
      const covered = justification !== undefined && (status === 'ABSENT' || status === 'LATE');
      if (covered) status = 'JUSTIFIED';
      summary[status] += 1;
      return {
        enrollmentId,
        date,
        lessonSessionId,
        status,
        minutesLate: status === 'LATE' ? (input?.minutesLate ?? null) : null,
        note: input?.note?.trim() || null,
        justificationId: covered ? justification.id : null,
        recordedById: user.id,
      };
    });

    await this.prisma.$transaction(async (tx) => {
      const toCreate = rows.filter((row) => !existing.some((e) => e.enrollmentId === row.enrollmentId));
      await tx.attendance.createMany({ data: toCreate });
      for (const row of rows) {
        const current = existing.find((e) => e.enrollmentId === row.enrollmentId);
        if (current) await tx.attendance.update({ where: { id: current.id }, data: row });
      }
    });

    return { saved: rows.length, summary };
  }

  /** Hoja de asistencia de un curso para un día: nómina con el estado registrado. */
  async sheet(user: AuthUser, courseId: string, dateText: string, lessonSessionId?: string) {
    const course = await this.access.courseForStaff(user, courseId);
    const { profile } = await this.countryConfigs.profileForInstitution(user.institutionId);
    const date = parseDateOnly(dateText, 'consulta');

    const [enrollments, sessions] = await Promise.all([
      this.prisma.enrollment.findMany({
        where: { courseId, status: 'ACTIVE', student: { user: { deletedAt: null } } },
        include: { student: { include: { user: true } } },
        orderBy: [{ student: { user: { lastName: 'asc' } } }, { student: { user: { firstName: 'asc' } } }],
      }),
      this.prisma.lessonSession.findMany({
        where: { date, courseSubject: { courseId } },
        include: { courseSubject: { include: { subject: true } }, signedBy: true },
        orderBy: { hourIndex: 'asc' },
      }),
    ]);
    if (lessonSessionId && !sessions.some((s) => s.id === lessonSessionId)) {
      throw new AppException(404, 'LESSON_SESSION_NOT_FOUND', 'Esa hora de clase no existe en la fecha indicada.');
    }

    const perLesson = profile.attendance.mode === 'PER_LESSON';
    // En modo por hora, sin elegir una clase no hay una única hoja que mostrar.
    const records =
      perLesson && !lessonSessionId
        ? []
        : await this.prisma.attendance.findMany({
            where: { enrollmentId: { in: enrollments.map((e) => e.id) }, date, lessonSessionId: lessonSessionId ?? null },
          });

    return {
      course: { id: course.id, name: `${course.gradeLevel.name} ${course.section}` },
      date: dateText,
      mode: profile.attendance.mode,
      taken: records.length > 0,
      lessonSessions: sessions.map((s) => ({
        id: s.id,
        hourIndex: s.hourIndex,
        subject: s.courseSubject.subject.name,
        topic: s.topic,
        signedBy: s.signedBy ? fullName(s.signedBy) : null,
      })),
      rows: enrollments.map((enrollment) => {
        const record = records.find((r) => r.enrollmentId === enrollment.id);
        return {
          enrollmentId: enrollment.id,
          studentId: enrollment.studentId,
          student: fullName(enrollment.student.user),
          status: record?.status ?? null,
          minutesLate: record?.minutesLate ?? null,
          note: record?.note ?? null,
        };
      }),
    };
  }

  /** Resumen y detalle de un estudiante. Por defecto, el año lectivo actual. */
  async studentAttendance(user: AuthUser, studentId: string, fromText?: string, toText?: string) {
    await this.access.studentFor(user, studentId);

    let from = fromText ? parseDateOnly(fromText, 'inicio') : undefined;
    let to = toText ? parseDateOnly(toText, 'fin') : undefined;
    if (!from && !to) {
      const year = await this.prisma.academicYear.findFirst({
        where: { institutionId: user.institutionId, isCurrent: true },
      });
      from = year?.startDate;
      to = year?.endDate;
    }
    if (from && to && from > to) throw invalid('INVALID_DATE_RANGE', 'El rango de fechas está invertido.');

    const records = await this.prisma.attendance.findMany({
      where: { enrollment: { studentId }, date: { gte: from, lte: to } },
      include: { lessonSession: { include: { courseSubject: { include: { subject: true } } } } },
      orderBy: [{ date: 'desc' }, { lessonSession: { hourIndex: 'asc' } }],
    });

    const summary = emptySummary();
    for (const record of records) summary[record.status] += 1;
    const attended = summary.PRESENT + summary.LATE + summary.EARLY_EXIT;

    return {
      studentId,
      from: from ? toDateOnly(from) : null,
      to: to ? toDateOnly(to) : null,
      summary: {
        ...summary,
        total: records.length,
        // Asistencia efectiva: una ausencia justificada sigue siendo una ausencia.
        rate: records.length === 0 ? null : Math.round((attended / records.length) * 1000) / 1000,
      },
      incidents: records
        .filter((record) => record.status !== 'PRESENT')
        .map((record) => ({
          id: record.id,
          date: toDateOnly(record.date),
          status: record.status,
          minutesLate: record.minutesLate,
          note: record.note,
          justified: record.justificationId !== null,
          lesson: record.lessonSession
            ? { hourIndex: record.lessonSession.hourIndex, subject: record.lessonSession.courseSubject.subject.name }
            : null,
        })),
    };
  }

  private async resolveSession(
    user: AuthUser,
    courseId: string,
    dto: BulkAttendanceDto,
    mode: 'DAILY' | 'PER_LESSON',
  ): Promise<string | null> {
    if (mode === 'DAILY') {
      if (dto.lessonSessionId) {
        throw invalid('LESSON_SESSION_NOT_ALLOWED', 'Esta institución registra la asistencia por día, no por hora de clase.');
      }
      return null;
    }
    if (!dto.lessonSessionId) {
      throw invalid('LESSON_SESSION_REQUIRED', 'Esta institución registra la asistencia por hora: firma la clase primero.');
    }
    const session = await this.prisma.lessonSession.findFirst({
      where: { id: dto.lessonSessionId, courseSubject: { courseId } },
      include: { courseSubject: true },
    });
    if (!session) throw new AppException(404, 'LESSON_SESSION_NOT_FOUND', 'La hora de clase no existe en este curso.');
    if (toDateOnly(session.date) !== dto.date) {
      throw invalid('DATE_MISMATCH', 'La fecha no coincide con la de la clase firmada.');
    }
    if (!this.access.isDirector(user) && session.courseSubject.teacherId !== user.id) {
      throw new AppException(403, 'FORBIDDEN', 'Solo el docente de esa clase puede registrar su asistencia.');
    }
    return session.id;
  }

  private assertDateOpen(year: YearWindow, date: Date, timezone: string): void {
    if (date < year.startDate || date > year.endDate) {
      throw invalid('DATE_OUTSIDE_YEAR', 'La fecha está fuera del año lectivo del curso.');
    }
    // "Hoy" según el reloj de la institución, no el del servidor.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
    if (toDateOnly(date) > today) throw invalid('FUTURE_DATE', 'No se puede registrar asistencia de una fecha futura.');

    const period = year.periods.find((p) => date >= p.startDate && date <= p.endDate);
    if (period?.isClosed) throw invalid('PERIOD_CLOSED', `${period.name} está cerrado.`);
  }
}
