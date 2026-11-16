import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export type StudentRelation = 'DIRECTOR' | 'SELF' | 'GUARDIAN' | 'TEACHER';

/** Prisma: cursos en los que un usuario es tutor o dicta alguna materia. */
export const courseTaughtBy = (userId: string) => ({
  OR: [{ tutorId: userId }, { courseSubjects: { some: { teacherId: userId } } }],
});

/**
 * Comprobaciones de pertenencia. Los permisos del rol dicen qué tipo de acción
 * puede hacer un usuario; esto decide sobre qué curso o estudiante concreto.
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  isDirector(user: AuthUser): boolean {
    return user.roles.includes('DIRECTOR') || user.roles.includes('SUPER_ADMIN');
  }

  /** Devuelve el curso si el usuario es director o docente vinculado a él. */
  async courseForStaff(user: AuthUser, courseId: string) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, academicYear: { institutionId: user.institutionId } },
      include: {
        gradeLevel: true,
        academicYear: { include: { periods: true } },
        courseSubjects: { select: { id: true, teacherId: true } },
      },
    });
    if (!course) throw new AppException(404, 'COURSE_NOT_FOUND', 'El curso no existe.');

    const teaches = course.tutorId === user.id || course.courseSubjects.some((cs) => cs.teacherId === user.id);
    if (!this.isDirector(user) && !teaches) {
      throw new AppException(403, 'FORBIDDEN', 'Solo puedes operar sobre tus propios cursos.');
    }
    return course;
  }

  /** Devuelve el estudiante y la relación del usuario con él, o rechaza el acceso. */
  async studentFor(user: AuthUser, studentId: string) {
    const student = await this.prisma.studentProfile.findFirst({
      where: { id: studentId, user: { institutionId: user.institutionId, deletedAt: null } },
      include: { user: true, guardians: { where: { guardianId: user.id } } },
    });
    if (!student) throw new AppException(404, 'STUDENT_NOT_FOUND', 'El estudiante no existe.');

    let relation: StudentRelation | undefined;
    let canJustify = false;
    if (this.isDirector(user)) {
      relation = 'DIRECTOR';
    } else if (student.userId === user.id) {
      relation = 'SELF';
      canJustify = true;
    } else if (student.guardians.length > 0) {
      relation = 'GUARDIAN';
      canJustify = student.guardians[0].canJustify;
    } else {
      const teaches = await this.prisma.enrollment.count({
        where: { studentId, status: 'ACTIVE', course: courseTaughtBy(user.id) },
      });
      if (teaches > 0) relation = 'TEACHER';
    }

    if (!relation) throw new AppException(403, 'FORBIDDEN', 'No tienes acceso a este estudiante.');
    return { student, relation, canJustify };
  }

  /** Solo el docente titular de la materia (o el director) gestiona sus notas. */
  assertSubjectOwner(user: AuthUser, teacherId: string): void {
    if (!this.isDirector(user) && teacherId !== user.id) {
      throw new AppException(403, 'FORBIDDEN', 'Solo el docente de la materia puede gestionar sus calificaciones.');
    }
  }
}
