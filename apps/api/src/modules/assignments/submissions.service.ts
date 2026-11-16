import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { GradebookService } from '../gradebook/gradebook.service';
import { assignmentInclude, AssignmentsService, serializeAssignment } from './assignments.service';
import type { GradeSubmissionDto, RubricCriterionDto, SaveSubmissionDto } from './dto/assignment.dto';

const submissionInclude = {
  files: { include: { file: true } },
  grade: true,
  enrollment: { include: { student: { include: { user: true } } } },
} satisfies Prisma.SubmissionInclude;

type SubmissionWithDetails = Prisma.SubmissionGetPayload<{ include: typeof submissionInclude }>;

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);
const round2 = (value: number) => Math.round(value * 100) / 100;

function serializeSubmission(submission: SubmissionWithDetails) {
  return {
    id: submission.id,
    status: submission.status,
    textAnswer: submission.textAnswer,
    submittedAt: submission.submittedAt,
    isLate: submission.isLate,
    feedback: submission.feedback,
    rubricScores: submission.rubricScores,
    score: submission.grade?.score == null ? null : Number(submission.grade.score),
    files: submission.files.map((f) => ({ id: f.file.id, fileName: f.file.fileName })),
  };
}

@Injectable()
export class SubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly assignments: AssignmentsService,
    private readonly gradebook: GradebookService,
  ) {}

  /** El estudiante guarda un borrador o entrega. Puede reenviar mientras no esté calificada. */
  async save(user: AuthUser, assignmentId: string, dto: SaveSubmissionDto) {
    const assignment = await this.assignments.findInInstitution(user, assignmentId);
    const enrollment = await this.prisma.enrollment.findFirst({
      where: { courseId: assignment.courseSubject.courseId, status: 'ACTIVE', student: { userId: user.id } },
    });
    if (!enrollment || !assignment.publishedAt) {
      throw new AppException(404, 'ASSIGNMENT_NOT_FOUND', 'La tarea no existe.');
    }
    if (assignment.period.isClosed) throw invalid('PERIOD_CLOSED', `${assignment.period.name} está cerrado.`);

    const key = { assignmentId_enrollmentId: { assignmentId, enrollmentId: enrollment.id } };
    const current = await this.prisma.submission.findUnique({ where: key, include: { files: true } });
    if (current?.status === 'GRADED') {
      throw new AppException(409, 'ALREADY_GRADED', 'La entrega ya fue calificada y no se puede modificar.');
    }

    const now = new Date();
    const isLate = now > assignment.dueAt;
    if (isLate && !assignment.allowLate) {
      throw invalid('DEADLINE_PASSED', 'El plazo de entrega terminó y esta tarea no admite entregas tardías.');
    }

    const fileIds = dto.fileIds ?? current?.files.map((f) => f.fileId) ?? [];
    if (dto.fileIds) {
      // Solo se entregan archivos que subió el propio estudiante.
      const owned = await this.prisma.fileAsset.count({
        where: { id: { in: dto.fileIds }, institutionId: user.institutionId, uploaderId: user.id },
      });
      if (owned !== dto.fileIds.length) throw invalid('FILES_NOT_FOUND', 'Hay archivos que no existen o no subiste tú.');
    }
    const textAnswer = dto.textAnswer === undefined ? (current?.textAnswer ?? null) : dto.textAnswer.trim() || null;
    if (dto.submit && !textAnswer && fileIds.length === 0) {
      throw invalid('EMPTY_SUBMISSION', 'Escribe una respuesta o adjunta al menos un archivo antes de entregar.');
    }

    const data = {
      status: dto.submit ? ('SUBMITTED' as const) : ('DRAFT' as const),
      textAnswer,
      submittedAt: dto.submit ? now : null,
      isLate: dto.submit ? isLate : false,
    };
    const saved = await this.prisma.$transaction(async (tx) => {
      const submission = await tx.submission.upsert({
        where: key,
        update: data,
        create: { assignmentId, enrollmentId: enrollment.id, ...data },
      });
      if (dto.fileIds) {
        await tx.submissionFile.deleteMany({ where: { submissionId: submission.id } });
        await tx.submissionFile.createMany({ data: dto.fileIds.map((fileId) => ({ submissionId: submission.id, fileId })) });
      }
      return tx.submission.findUniqueOrThrow({ where: { id: submission.id }, include: submissionInclude });
    });
    return serializeSubmission(saved);
  }

  /** Nómina del curso con la entrega de cada estudiante (o null si no entregó). */
  async listForAssignment(user: AuthUser, assignmentId: string) {
    const assignment = await this.assignments.findInInstitution(user, assignmentId);
    await this.access.courseForStaff(user, assignment.courseSubject.courseId);

    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId: assignment.courseSubject.courseId, status: 'ACTIVE', student: { user: { deletedAt: null } } },
      include: { student: { include: { user: true } } },
      orderBy: [{ student: { user: { lastName: 'asc' } } }, { student: { user: { firstName: 'asc' } } }],
    });
    // Los borradores son privados del estudiante hasta que entrega.
    const submissions = await this.prisma.submission.findMany({
      where: { assignmentId, status: { not: 'DRAFT' } },
      include: submissionInclude,
    });
    return {
      assignment: serializeAssignment(assignment),
      rows: enrollments.map((enrollment) => {
        const submission = submissions.find((s) => s.enrollmentId === enrollment.id);
        return {
          enrollmentId: enrollment.id,
          studentId: enrollment.studentId,
          student: `${enrollment.student.user.lastName}, ${enrollment.student.user.firstName}`,
          submission: submission ? serializeSubmission(submission) : null,
        };
      }),
    };
  }

  /** Califica la entrega, escribe la nota en el libro y recalcula el promedio del periodo. */
  async grade(user: AuthUser, submissionId: string, dto: GradeSubmissionDto) {
    const { submission, assignment } = await this.findForOwner(user, submissionId);
    if (assignment.period.isClosed) throw invalid('PERIOD_CLOSED', `${assignment.period.name} está cerrado.`);
    if (!assignment.gradeItem || assignment.maxScore === null) {
      throw invalid('NOT_GRADABLE', 'Esta tarea no lleva calificación; usa la devolución con comentarios.');
    }
    if (submission.status !== 'SUBMITTED' && submission.status !== 'GRADED') {
      throw invalid('NOT_SUBMITTED', 'Solo se califican entregas enviadas.');
    }

    const maxScore = Number(assignment.maxScore);
    const score = this.resolveScore(dto, assignment.rubric as RubricCriterionDto[] | null);
    if (score > maxScore) throw invalid('SCORE_OUT_OF_RANGE', `El puntaje máximo de esta tarea es ${maxScore}.`);

    const gradeItemId = assignment.gradeItem.id;
    const gradeKey = { gradeItemId_enrollmentId: { gradeItemId, enrollmentId: submission.enrollmentId } };
    await this.prisma.$transaction(async (tx) => {
      await tx.submission.update({
        where: { id: submissionId },
        data: {
          status: 'GRADED',
          feedback: dto.feedback?.trim() || null,
          rubricScores: dto.rubricScores ? (dto.rubricScores as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
        },
      });
      await tx.grade.upsert({
        where: gradeKey,
        update: { score, submissionId, gradedById: user.id, gradedAt: new Date() },
        create: { gradeItemId, enrollmentId: submission.enrollmentId, submissionId, score, gradedById: user.id },
      });
    });

    const engine = await this.gradebook.engineFor(user.institutionId);
    const periodGrade = await this.gradebook.recomputePeriodGrade(
      engine,
      submission.enrollmentId,
      assignment.courseSubjectId,
      assignment.periodId,
    );
    return {
      submission: { id: submissionId, status: 'GRADED' },
      grade: { score, maxScore, normalized: this.gradebook.normalize(engine, score, maxScore) },
      periodGrade,
    };
  }

  /** Devuelve la entrega con comentarios para que el estudiante la corrija y reenvíe. */
  async returnForRevision(user: AuthUser, submissionId: string, feedback: string) {
    const { submission } = await this.findForOwner(user, submissionId);
    if (submission.status !== 'SUBMITTED') {
      throw invalid('NOT_SUBMITTED', 'Solo se devuelven entregas enviadas y aún sin calificar.');
    }
    const updated = await this.prisma.submission.update({
      where: { id: submissionId },
      data: { status: 'RETURNED', feedback: feedback.trim() },
      include: submissionInclude,
    });
    return serializeSubmission(updated);
  }

  private async findForOwner(user: AuthUser, submissionId: string) {
    const submission = await this.prisma.submission.findFirst({
      where: {
        id: submissionId,
        assignment: { courseSubject: { course: { academicYear: { institutionId: user.institutionId } } } },
      },
      include: { assignment: { include: assignmentInclude } },
    });
    if (!submission) throw new AppException(404, 'SUBMISSION_NOT_FOUND', 'La entrega no existe.');
    this.assignments.assertOwner(user, submission.assignment.courseSubject.teacherId);
    return { submission, assignment: submission.assignment };
  }

  private resolveScore(dto: GradeSubmissionDto, rubric: RubricCriterionDto[] | null): number {
    if (!dto.rubricScores) {
      if (dto.score === undefined) throw invalid('SCORE_REQUIRED', 'Indica el puntaje o los puntos por criterio.');
      return dto.score;
    }
    if (!rubric || rubric.length === 0) throw invalid('NO_RUBRIC', 'Esta tarea no tiene rúbrica.');

    const expected = rubric.map((c) => c.criterion.trim()).sort();
    const received = dto.rubricScores.map((s) => s.criterion.trim()).sort();
    if (expected.join('|') !== received.join('|')) {
      throw invalid('RUBRIC_MISMATCH', 'Los criterios calificados no coinciden con la rúbrica.', { expected });
    }
    for (const item of dto.rubricScores) {
      const criterion = rubric.find((c) => c.criterion.trim() === item.criterion.trim())!;
      if (item.points > criterion.maxPoints) {
        throw invalid('SCORE_OUT_OF_RANGE', `"${criterion.criterion}" vale como máximo ${criterion.maxPoints} puntos.`);
      }
    }
    const total = round2(dto.rubricScores.reduce((sum, item) => sum + item.points, 0));
    if (dto.score !== undefined && dto.score !== total) {
      throw invalid('RUBRIC_MISMATCH', `El puntaje (${dto.score}) no coincide con la suma de la rúbrica (${total}).`);
    }
    return total;
  }
}
