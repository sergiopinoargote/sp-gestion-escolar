import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService, courseTaughtBy } from '../access/access.service';
import { visibleResourceWhere } from '../library/library-visibility';
import type { AttachmentDto, CreateAssignmentDto, QuestionDto, RubricCriterionDto, UpdateAssignmentDto } from './dto/assignment.dto';
import { questionRows, questionsTotal, validateQuestions } from './questions';

export const assignmentInclude = {
  courseSubject: { include: { subject: true, teacher: true, course: { include: { gradeLevel: true } } } },
  period: true,
  category: true,
  attachments: { include: { file: true }, orderBy: { title: 'asc' } },
  gradeItem: true,
  questions: { orderBy: { order: 'asc' }, include: { resource: { select: { id: true, title: true } } } },
} satisfies Prisma.AssignmentInclude;

export type AssignmentWithDetails = Prisma.AssignmentGetPayload<{ include: typeof assignmentInclude }>;

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);
const sum = (rubric: RubricCriterionDto[]) => Math.round(rubric.reduce((total, c) => total + c.maxPoints, 0) * 100) / 100;

/**
 * `revealAnswers`: el personal siempre ve la respuesta correcta; el estudiante, solo cuando su entrega
 * ya está calificada.
 */
export function serializeAnswer(a: {
  questionId: string;
  answer: Prisma.JsonValue;
  autoPoints: Prisma.Decimal | null;
  teacherPoints: Prisma.Decimal | null;
  comment: string | null;
}) {
  return {
    questionId: a.questionId,
    answer: a.answer,
    autoPoints: a.autoPoints === null ? null : Number(a.autoPoints),
    teacherPoints: a.teacherPoints === null ? null : Number(a.teacherPoints),
    comment: a.comment,
  };
}

export function serializeAssignment(assignment: AssignmentWithDetails, revealAnswers = true) {
  const { courseSubject } = assignment;
  return {
    id: assignment.id,
    title: assignment.title,
    instructions: assignment.instructions,
    type: assignment.type,
    courseSubjectId: assignment.courseSubjectId,
    subject: courseSubject.subject.name,
    course: `${courseSubject.course.gradeLevel.name} ${courseSubject.course.section}`,
    teacher: `${courseSubject.teacher.lastName}, ${courseSubject.teacher.firstName}`,
    period: { id: assignment.period.id, name: assignment.period.name },
    category: assignment.category ? { id: assignment.category.id, code: assignment.category.code, name: assignment.category.name } : null,
    maxScore: assignment.maxScore === null ? null : Number(assignment.maxScore),
    gradable: assignment.categoryId !== null && assignment.maxScore !== null,
    rubric: assignment.rubric,
    dueAt: assignment.dueAt,
    allowLate: assignment.allowLate,
    publishedAt: assignment.publishedAt,
    attachments: assignment.attachments.map((attachment) => ({
      id: attachment.id,
      title: attachment.title,
      url: attachment.url,
      file: attachment.file ? { id: attachment.file.id, fileName: attachment.file.fileName } : null,
    })),
    questions: assignment.questions.map((q) => ({
      id: q.id,
      order: q.order,
      kind: q.kind,
      prompt: q.prompt,
      options: q.options,
      points: Number(q.points),
      resource: q.resource,
      pageFrom: q.pageFrom,
      pageTo: q.pageTo,
      ...(revealAnswers ? { correct: q.correct ?? null } : {}),
    })),
  };
}

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async create(user: AuthUser, courseSubjectId: string, dto: CreateAssignmentDto) {
    const courseSubject = await this.prisma.courseSubject.findFirst({
      where: { id: courseSubjectId, course: { academicYear: { institutionId: user.institutionId } } },
      include: { course: { include: { academicYear: { include: { periods: true, gradeCategories: true } } } } },
    });
    if (!courseSubject) throw new AppException(404, 'COURSE_SUBJECT_NOT_FOUND', 'La materia del curso no existe.');
    this.assertOwner(user, courseSubject.teacherId);

    const year = courseSubject.course.academicYear;
    const period = year.periods.find((p) => p.id === dto.periodId);
    if (!period) throw invalid('INVALID_PERIOD', 'El periodo no pertenece al año lectivo de este curso.');
    if (period.isClosed) throw invalid('PERIOD_CLOSED', `${period.name} está cerrado.`);
    if (dto.categoryId && !year.gradeCategories.some((c) => c.id === dto.categoryId)) {
      throw invalid('INVALID_CATEGORY', 'La categoría no pertenece al año lectivo de este curso.');
    }
    const questions = dto.questions ?? [];
    const maxScore = await this.resolveQuestions(user, questions, dto.categoryId ?? null, dto.maxScore ?? null, dto.rubric ?? null);
    this.assertGrading(dto.categoryId ?? null, maxScore, dto.rubric ?? null);
    await this.assertAttachments(user, dto.attachments ?? []);

    const assignment = await this.prisma.assignment.create({
      data: {
        courseSubjectId,
        periodId: period.id,
        categoryId: dto.categoryId ?? null,
        createdById: user.id,
        title: dto.title.trim(),
        instructions: dto.instructions.trim(),
        type: dto.type ?? 'HOMEWORK',
        maxScore,
        rubric: (dto.rubric as unknown as Prisma.InputJsonValue) ?? Prisma.JsonNull,
        dueAt: new Date(dto.dueAt),
        allowLate: dto.allowLate ?? false,
        attachments: { create: this.attachmentRows(dto.attachments ?? []) },
        questions: { create: questionRows(questions) },
      },
      include: assignmentInclude,
    });
    return serializeAssignment(assignment);
  }

  async update(user: AuthUser, id: string, dto: UpdateAssignmentDto) {
    const assignment = await this.findForOwner(user, id);
    if (assignment.period.isClosed) throw invalid('PERIOD_CLOSED', `${assignment.period.name} está cerrado.`);

    if (dto.questions !== undefined && assignment.publishedAt) {
      throw new AppException(409, 'QUESTIONS_LOCKED', 'Tras publicar, las preguntas ya no se pueden cambiar.');
    }
    const changesGrading = dto.categoryId !== undefined || dto.maxScore !== undefined || dto.rubric !== undefined;
    if (assignment.publishedAt && changesGrading) {
      throw invalid('LOCKED_AFTER_PUBLISH', 'Tras publicar no se pueden cambiar la categoría, el puntaje ni la rúbrica.');
    }
    if (changesGrading) {
      if (dto.categoryId) {
        const category = await this.prisma.gradeCategory.findFirst({
          where: { id: dto.categoryId, academicYearId: assignment.period.academicYearId },
        });
        if (!category) throw invalid('INVALID_CATEGORY', 'La categoría no pertenece al año lectivo de este curso.');
      }
    }
    let maxScore = dto.maxScore;
    if (changesGrading || dto.questions !== undefined) {
      const categoryId = dto.categoryId ?? assignment.categoryId;
      const rubric = dto.rubric ?? (assignment.rubric as RubricCriterionDto[] | null);
      const questions: QuestionDto[] =
        dto.questions ??
        assignment.questions.map((q) => ({
          kind: q.kind,
          prompt: q.prompt,
          points: Number(q.points),
          options: (q.options as string[] | null) ?? undefined,
          correct: (q.correct as number | boolean | null) ?? undefined,
          resourceId: q.resourceId ?? undefined,
          pageFrom: q.pageFrom ?? undefined,
          pageTo: q.pageTo ?? undefined,
        }));
      const current = dto.maxScore ?? (assignment.maxScore === null ? null : Number(assignment.maxScore));
      // Al cambiar las preguntas, el puntaje anterior ya no sirve de referencia: manda la suma nueva.
      const resolved = await this.resolveQuestions(user, dto.questions ?? [], categoryId, dto.questions ? (dto.maxScore ?? null) : current, rubric, questions);
      this.assertGrading(categoryId, resolved, rubric);
      maxScore = questions.length > 0 ? (resolved ?? undefined) : dto.maxScore;
    }
    if (dto.attachments) await this.assertAttachments(user, dto.attachments);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.attachments) await tx.assignmentAttachment.deleteMany({ where: { assignmentId: id } });
      if (dto.questions) await tx.assignmentQuestion.deleteMany({ where: { assignmentId: id } });
      const result = await tx.assignment.update({
        where: { id },
        data: {
          title: dto.title?.trim(),
          instructions: dto.instructions?.trim(),
          type: dto.type,
          dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
          allowLate: dto.allowLate,
          categoryId: dto.categoryId,
          maxScore,
          rubric: dto.rubric ? (dto.rubric as unknown as Prisma.InputJsonValue) : undefined,
          attachments: dto.attachments ? { create: this.attachmentRows(dto.attachments) } : undefined,
          questions: dto.questions ? { create: questionRows(dto.questions) } : undefined,
        },
        include: assignmentInclude,
      });
      // La columna del libro de calificaciones sigue al título y la fecha de la tarea.
      if (result.gradeItem) {
        await tx.gradeItem.update({ where: { id: result.gradeItem.id }, data: { title: result.title, date: result.dueAt } });
      }
      return result;
    });
    return serializeAssignment(updated);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const assignment = await this.findForOwner(user, id);
    if (assignment.publishedAt) {
      throw new AppException(409, 'ALREADY_PUBLISHED', 'Una tarea publicada no se puede eliminar.');
    }
    await this.prisma.assignment.delete({ where: { id } });
  }

  /** Publicar la hace visible a los estudiantes y, si se califica, crea su columna de notas. */
  async publish(user: AuthUser, id: string) {
    const assignment = await this.findForOwner(user, id);
    if (assignment.publishedAt) throw new AppException(409, 'ALREADY_PUBLISHED', 'La tarea ya está publicada.');
    if (assignment.period.isClosed) throw invalid('PERIOD_CLOSED', `${assignment.period.name} está cerrado.`);

    const published = await this.prisma.$transaction(async (tx) => {
      if (assignment.categoryId && assignment.maxScore !== null) {
        await tx.gradeItem.create({
          data: {
            courseSubjectId: assignment.courseSubjectId,
            periodId: assignment.periodId,
            categoryId: assignment.categoryId,
            assignmentId: id,
            title: assignment.title,
            maxScore: assignment.maxScore,
            date: assignment.dueAt,
          },
        });
      }
      return tx.assignment.update({ where: { id }, data: { publishedAt: new Date() }, include: assignmentInclude });
    });
    return serializeAssignment(published);
  }

  /** Tareas de una materia para el personal del curso, borradores incluidos. */
  async listForCourseSubject(user: AuthUser, courseSubjectId: string) {
    const courseSubject = await this.prisma.courseSubject.findFirst({
      where: { id: courseSubjectId, course: { academicYear: { institutionId: user.institutionId } } },
    });
    if (!courseSubject) throw new AppException(404, 'COURSE_SUBJECT_NOT_FOUND', 'La materia del curso no existe.');
    await this.access.courseForStaff(user, courseSubject.courseId);

    const assignments = await this.prisma.assignment.findMany({
      where: { courseSubjectId },
      include: { ...assignmentInclude, submissions: { select: { status: true } } },
      orderBy: { dueAt: 'asc' },
    });
    return assignments.map(({ submissions, ...assignment }) => ({
      ...serializeAssignment(assignment),
      submitted: submissions.filter((s) => s.status === 'SUBMITTED').length,
      graded: submissions.filter((s) => s.status === 'GRADED').length,
    }));
  }

  /** Detalle para el personal del curso o para un estudiante matriculado (solo publicadas). */
  async detail(user: AuthUser, id: string) {
    const assignment = await this.findInInstitution(user, id);
    const courseId = assignment.courseSubject.courseId;

    const isStaff =
      this.access.isDirector(user) ||
      (await this.prisma.course.count({ where: { id: courseId, ...courseTaughtBy(user.id) } })) > 0;
    if (isStaff) return serializeAssignment(assignment);

    const enrollment = await this.prisma.enrollment.findFirst({
      where: { courseId, status: 'ACTIVE', student: { userId: user.id } },
    });
    // Un borrador o una tarea de otro curso no existen para el estudiante.
    if (!enrollment || !assignment.publishedAt) {
      throw new AppException(404, 'ASSIGNMENT_NOT_FOUND', 'La tarea no existe.');
    }
    const submission = await this.prisma.submission.findUnique({
      where: { assignmentId_enrollmentId: { assignmentId: id, enrollmentId: enrollment.id } },
      include: { files: { include: { file: true } }, grade: true, answers: true },
    });
    return {
      ...serializeAssignment(assignment, submission?.status === 'GRADED'),
      submission: submission
        ? {
            id: submission.id,
            status: submission.status,
            textAnswer: submission.textAnswer,
            submittedAt: submission.submittedAt,
            isLate: submission.isLate,
            feedback: submission.feedback,
            score: submission.grade?.score == null ? null : Number(submission.grade.score),
            files: submission.files.map((f) => ({ id: f.file.id, fileName: f.file.fileName, questionId: f.questionId })),
            answers: submission.answers.map(serializeAnswer),
          }
        : null,
    };
  }

  async findInInstitution(user: AuthUser, id: string): Promise<AssignmentWithDetails> {
    const assignment = await this.prisma.assignment.findFirst({
      where: { id, courseSubject: { course: { academicYear: { institutionId: user.institutionId } } } },
      include: assignmentInclude,
    });
    if (!assignment) throw new AppException(404, 'ASSIGNMENT_NOT_FOUND', 'La tarea no existe.');
    return assignment;
  }

  async findForOwner(user: AuthUser, id: string): Promise<AssignmentWithDetails> {
    const assignment = await this.findInInstitution(user, id);
    this.assertOwner(user, assignment.courseSubject.teacherId);
    return assignment;
  }

  /** Solo el docente de la materia (o el director) gestiona sus tareas y notas. */
  assertOwner(user: AuthUser, teacherId: string): void {
    if (!this.access.isDirector(user) && teacherId !== user.id) {
      throw new AppException(403, 'FORBIDDEN', 'Solo el docente de la materia puede gestionar sus tareas.');
    }
  }

  private assertGrading(categoryId: string | null, maxScore: number | null, rubric: RubricCriterionDto[] | null): void {
    if ((categoryId === null) !== (maxScore === null)) {
      throw invalid('GRADING_INCOMPLETE', 'Una tarea calificada necesita categoría y puntaje máximo; una no calificada, ninguno.');
    }
    if (rubric && rubric.length > 0) {
      if (maxScore === null) throw invalid('GRADING_INCOMPLETE', 'Una rúbrica requiere que la tarea sea calificada.');
      if (new Set(rubric.map((c) => c.criterion.trim())).size !== rubric.length) {
        throw invalid('INVALID_RUBRIC', 'La rúbrica tiene criterios repetidos.');
      }
      if (sum(rubric) !== maxScore) {
        throw invalid('INVALID_RUBRIC', `La rúbrica suma ${sum(rubric)} puntos y el puntaje máximo es ${maxScore}.`);
      }
    }
  }

  /**
   * Valida las preguntas y devuelve el puntaje máximo de la tarea: la suma de puntos si tiene preguntas
   * y es calificada; si no, el puntaje recibido. `toValidate` son las preguntas nuevas (se validan y
   * se comprueban sus libros); `all`, las que quedarán en la tarea.
   */
  private async resolveQuestions(
    user: AuthUser,
    toValidate: QuestionDto[],
    categoryId: string | null,
    maxScore: number | null,
    rubric: RubricCriterionDto[] | null,
    all: QuestionDto[] = toValidate,
  ): Promise<number | null> {
    if (all.length === 0) return maxScore;
    if (rubric && rubric.length > 0) {
      throw invalid('QUESTIONS_WITH_RUBRIC', 'Una tarea con preguntas se puntúa por pregunta, no con rúbrica.');
    }
    validateQuestions(toValidate);
    const total = questionsTotal(all);
    if (maxScore !== null && maxScore !== total) {
      throw invalid('INVALID_MAX_SCORE', `Las preguntas suman ${total} puntos y el puntaje máximo es ${maxScore}.`);
    }
    const resourceIds = [...new Set(toValidate.flatMap((q) => (q.resourceId ? [q.resourceId] : [])))];
    if (resourceIds.length > 0) {
      const visible = await visibleResourceWhere(this.prisma, user, this.access.isDirector(user));
      const found = await this.prisma.libraryResource.count({ where: { id: { in: resourceIds }, isActive: true, AND: [visible] } });
      if (found !== resourceIds.length) {
        throw invalid('INVALID_RESOURCE_REF', 'Alguna pregunta apunta a un libro que no existe o que no puedes usar.');
      }
    }
    return categoryId === null ? null : total;
  }

  private async assertAttachments(user: AuthUser, attachments: AttachmentDto[]): Promise<void> {
    if (attachments.some((a) => (a.fileId === undefined) === (a.url === undefined))) {
      throw invalid('INVALID_ATTACHMENT', 'Cada adjunto lleva un archivo o un enlace, no ambos ni ninguno.');
    }
    const fileIds = attachments.flatMap((a) => (a.fileId ? [a.fileId] : []));
    const owned = await this.prisma.fileAsset.count({
      where: { id: { in: fileIds }, institutionId: user.institutionId, uploaderId: user.id },
    });
    if (owned !== new Set(fileIds).size) throw invalid('ATTACHMENT_NOT_FOUND', 'Hay adjuntos que no existen o no subiste tú.');
  }

  private attachmentRows(attachments: AttachmentDto[]) {
    return attachments.map((a) => ({ title: a.title.trim(), fileId: a.fileId ?? null, url: a.url ?? null }));
  }
}
