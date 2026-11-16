import type { Prisma, PrismaClient } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';

type Db = Pick<PrismaClient, 'courseSubject' | 'enrollment'>;
type Pair = { gradeLevelId: string; subjectId: string };

const pairClauses = (pairs: Pair[]): Prisma.LibraryResourceWhereInput[] =>
  pairs.map((p) => ({ courseSubjectId: null, gradeLevelId: p.gradeLevelId, subjectId: p.subjectId }));

/**
 * Qué recursos de la biblioteca puede ver un usuario (sin contar archivados).
 * - Dirección: todo lo de su institución.
 * - Docente: textos y guías de las materias y grados que dicta, y lo que subió él.
 * - Estudiante y representante: solo textos del estudiante de sus cursos activos.
 */
export async function visibleResourceWhere(prisma: Db, user: AuthUser, isDirector: boolean): Promise<Prisma.LibraryResourceWhereInput> {
  const inInstitution = { institutionId: user.institutionId };
  if (isDirector) return inInstitution;

  const [teaching, enrollments] = await Promise.all([
    prisma.courseSubject.findMany({
      where: { teacherId: user.id, course: { academicYear: { institutionId: user.institutionId } } },
      select: { id: true, subjectId: true, course: { select: { gradeLevelId: true } } },
    }),
    prisma.enrollment.findMany({
      where: {
        status: 'ACTIVE',
        course: { academicYear: { institutionId: user.institutionId } },
        student: { OR: [{ userId: user.id }, { guardians: { some: { guardianId: user.id } } }] },
      },
      select: { course: { select: { gradeLevelId: true, courseSubjects: { select: { id: true, subjectId: true } } } } },
    }),
  ]);

  const OR: Prisma.LibraryResourceWhereInput[] = [{ uploadedById: user.id }];
  if (teaching.length > 0) {
    OR.push({ courseSubjectId: { in: teaching.map((cs) => cs.id) } });
    OR.push(...pairClauses(teaching.map((cs) => ({ gradeLevelId: cs.course.gradeLevelId, subjectId: cs.subjectId }))));
  }
  const learning = enrollments.flatMap((e) =>
    e.course.courseSubjects.map((cs) => ({ id: cs.id, gradeLevelId: e.course.gradeLevelId, subjectId: cs.subjectId })),
  );
  if (learning.length > 0) {
    OR.push({
      kind: 'STUDENT_TEXT',
      OR: [{ courseSubjectId: { in: learning.map((cs) => cs.id) } }, ...pairClauses(learning)],
    });
  }
  return { ...inInstitution, OR };
}
