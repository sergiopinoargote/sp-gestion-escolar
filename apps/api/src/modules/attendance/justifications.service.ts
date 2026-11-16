import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { parseDateOnly, toDateOnly } from '../../common/dates';
import { paginated } from '../../common/pagination';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService, courseTaughtBy } from '../access/access.service';
import type { CreateJustificationDto, ListJustificationsQueryDto, ReviewJustificationDto } from './dto/attendance.dto';

const MAX_RANGE_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

const include = {
  enrollment: { include: { student: { include: { user: true } }, course: { include: { gradeLevel: true } } } },
  submittedBy: true,
  reviewedBy: true,
  attachment: true,
} satisfies Prisma.AbsenceJustificationInclude;

type JustificationWithDetails = Prisma.AbsenceJustificationGetPayload<{ include: typeof include }>;

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);
const fullName = (user: { firstName: string; lastName: string }) => `${user.lastName}, ${user.firstName}`;

@Injectable()
export class JustificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async create(user: AuthUser, studentId: string, dto: CreateJustificationDto) {
    const { relation, canJustify } = await this.access.studentFor(user, studentId);
    if (relation !== 'SELF' && relation !== 'GUARDIAN') {
      throw new AppException(403, 'FORBIDDEN', 'Solo el estudiante o su representante pueden enviar justificativos.');
    }
    if (!canJustify) {
      throw new AppException(403, 'CANNOT_JUSTIFY', 'Este representante no está autorizado a justificar ausencias.');
    }

    const fromDate = parseDateOnly(dto.fromDate, 'inicio');
    const toDate = parseDateOnly(dto.toDate, 'fin');
    if (fromDate > toDate) throw invalid('INVALID_DATE_RANGE', 'El rango de fechas está invertido.');
    if ((toDate.getTime() - fromDate.getTime()) / DAY + 1 > MAX_RANGE_DAYS) {
      throw invalid('RANGE_TOO_LONG', `Un justificativo cubre como máximo ${MAX_RANGE_DAYS} días.`);
    }

    const enrollment = await this.prisma.enrollment.findFirst({
      where: {
        studentId,
        status: 'ACTIVE',
        course: { academicYear: { startDate: { lte: fromDate }, endDate: { gte: toDate } } },
      },
    });
    if (!enrollment) {
      throw invalid('NOT_ENROLLED', 'El estudiante no tiene una matrícula activa que cubra esas fechas.');
    }

    if (dto.attachmentId) {
      // Solo se puede adjuntar un archivo que subió la misma persona.
      const attachment = await this.prisma.fileAsset.findFirst({
        where: { id: dto.attachmentId, institutionId: user.institutionId, uploaderId: user.id },
      });
      if (!attachment) throw invalid('ATTACHMENT_NOT_FOUND', 'El adjunto no existe o no lo subiste tú.');
    }

    const justification = await this.prisma.absenceJustification.create({
      data: {
        enrollmentId: enrollment.id,
        submittedById: user.id,
        fromDate,
        toDate,
        reason: dto.reason.trim(),
        attachmentId: dto.attachmentId ?? null,
      },
      include,
    });
    return this.serialize(justification);
  }

  async listForStudent(user: AuthUser, studentId: string) {
    await this.access.studentFor(user, studentId);
    const items = await this.prisma.absenceJustification.findMany({
      where: { enrollment: { studentId } },
      include,
      orderBy: { createdAt: 'desc' },
    });
    return items.map((item) => this.serialize(item));
  }

  /** Bandeja de revisión: el director ve toda la escuela; el docente, sus cursos. */
  async listForReview(user: AuthUser, query: ListJustificationsQueryDto) {
    const where: Prisma.AbsenceJustificationWhereInput = {
      status: query.status,
      enrollment: {
        course: {
          academicYear: { institutionId: user.institutionId },
          ...(this.access.isDirector(user) ? {} : courseTaughtBy(user.id)),
        },
      },
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.absenceJustification.findMany({
        where,
        include,
        orderBy: { createdAt: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.absenceJustification.count({ where }),
    ]);
    return paginated(items.map((item) => this.serialize(item)), total, query);
  }

  async review(user: AuthUser, id: string, dto: ReviewJustificationDto) {
    const justification = await this.prisma.absenceJustification.findFirst({
      where: { id, enrollment: { course: { academicYear: { institutionId: user.institutionId } } } },
      include: { enrollment: true },
    });
    if (!justification) throw new AppException(404, 'JUSTIFICATION_NOT_FOUND', 'El justificativo no existe.');
    await this.access.courseForStaff(user, justification.enrollment.courseId);
    if (justification.status !== 'PENDING') {
      throw new AppException(409, 'ALREADY_REVIEWED', 'Este justificativo ya fue revisado.');
    }

    const { reviewed, attendanceUpdated } = await this.prisma.$transaction(async (tx) => {
      const reviewed = await tx.absenceJustification.update({
        where: { id },
        data: { status: dto.status, reviewNote: dto.reviewNote?.trim() || null, reviewedById: user.id, reviewedAt: new Date() },
        include,
      });
      if (dto.status !== 'APPROVED') return { reviewed, attendanceUpdated: 0 };

      // Aprobar convierte en justificadas las ausencias y atrasos ya registrados en el rango.
      const updated = await tx.attendance.updateMany({
        where: {
          enrollmentId: justification.enrollmentId,
          date: { gte: justification.fromDate, lte: justification.toDate },
          status: { in: ['ABSENT', 'LATE'] },
        },
        data: { status: 'JUSTIFIED', justificationId: id, minutesLate: null },
      });
      return { reviewed, attendanceUpdated: updated.count };
    });

    return { ...this.serialize(reviewed), attendanceUpdated };
  }

  private serialize(item: JustificationWithDetails) {
    const { enrollment } = item;
    return {
      id: item.id,
      status: item.status,
      student: { studentId: enrollment.studentId, name: fullName(enrollment.student.user) },
      course: `${enrollment.course.gradeLevel.name} ${enrollment.course.section}`,
      fromDate: toDateOnly(item.fromDate),
      toDate: toDateOnly(item.toDate),
      reason: item.reason,
      attachment: item.attachment ? { id: item.attachment.id, fileName: item.attachment.fileName } : null,
      submittedBy: fullName(item.submittedBy),
      createdAt: item.createdAt,
      reviewedBy: item.reviewedBy ? fullName(item.reviewedBy) : null,
      reviewedAt: item.reviewedAt,
      reviewNote: item.reviewNote,
    };
  }
}
