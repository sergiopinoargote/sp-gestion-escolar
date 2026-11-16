import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth-user';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { assignmentInclude, serializeAssignment } from './assignments.service';

type Filter = 'pending' | 'submitted' | 'graded' | undefined;

/** Tareas publicadas de un estudiante en el año actual, con el estado de su entrega. */
@Injectable()
export class StudentAssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async list(user: AuthUser, studentId: string, filter: Filter) {
    await this.access.studentFor(user, studentId);

    const enrollments = await this.prisma.enrollment.findMany({
      where: { studentId, status: 'ACTIVE', course: { academicYear: { isCurrent: true } } },
      select: { id: true, courseId: true },
    });
    const enrollmentIds = enrollments.map((e) => e.id);
    const assignments = await this.prisma.assignment.findMany({
      where: { publishedAt: { not: null }, courseSubject: { courseId: { in: enrollments.map((e) => e.courseId) } } },
      include: {
        ...assignmentInclude,
        submissions: { where: { enrollmentId: { in: enrollmentIds } }, include: { grade: true } },
      },
      orderBy: { dueAt: 'asc' },
    });

    const now = new Date();
    return assignments
      .map(({ submissions, ...assignment }) => {
        const submission = submissions[0];
        const state = submission?.status === 'GRADED' ? 'graded' : submission?.status === 'SUBMITTED' ? 'submitted' : 'pending';
        return {
          ...serializeAssignment(assignment, submission?.status === 'GRADED'),
          state,
          overdue: state === 'pending' && now > assignment.dueAt,
          submission: submission
            ? {
                id: submission.id,
                status: submission.status,
                submittedAt: submission.submittedAt,
                isLate: submission.isLate,
                feedback: submission.feedback,
                score: submission.grade?.score == null ? null : Number(submission.grade.score),
              }
            : null,
        };
      })
      .filter((item) => !filter || item.state === filter);
  }
}
