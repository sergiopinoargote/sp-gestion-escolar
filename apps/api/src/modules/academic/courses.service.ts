import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { CourseSubjectItemDto, CreateCourseDto } from './dto/academic.dto';

const courseInclude = {
  gradeLevel: true,
  academicYear: true,
  tutor: true,
  courseSubjects: { include: { subject: true, teacher: true }, orderBy: { subject: { name: 'asc' } } },
  _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } },
} satisfies Prisma.CourseInclude;

type CourseWithDetails = Prisma.CourseGetPayload<{ include: typeof courseInclude }>;

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);
const person = (user: { id: string; firstName: string; lastName: string }) => ({
  id: user.id,
  firstName: user.firstName,
  lastName: user.lastName,
});

@Injectable()
export class CoursesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(institutionId: string, dto: CreateCourseDto) {
    const [year, gradeLevel] = await Promise.all([
      this.prisma.academicYear.findFirst({ where: { id: dto.academicYearId, institutionId } }),
      this.prisma.gradeLevel.findFirst({ where: { id: dto.gradeLevelId, institutionId } }),
    ]);
    if (!year) throw new AppException(404, 'ACADEMIC_YEAR_NOT_FOUND', 'El año lectivo no existe.');
    if (!gradeLevel) throw new AppException(404, 'GRADE_LEVEL_NOT_FOUND', 'El grado no existe.');
    if (year.isClosed) throw invalid('YEAR_CLOSED', 'El año lectivo está cerrado.');
    if (dto.tutorId) await this.assertTeachers(institutionId, [dto.tutorId]);

    const course = await this.prisma.course.create({
      data: {
        academicYearId: year.id,
        gradeLevelId: gradeLevel.id,
        section: dto.section,
        tutorId: dto.tutorId ?? null,
        capacity: dto.capacity ?? null,
      },
      include: courseInclude,
    });
    return this.serialize(course);
  }

  async list(institutionId: string, academicYearId?: string) {
    const year = await this.prisma.academicYear.findFirst({
      where: academicYearId ? { id: academicYearId, institutionId } : { institutionId, isCurrent: true },
    });
    if (!year) {
      if (academicYearId) throw new AppException(404, 'ACADEMIC_YEAR_NOT_FOUND', 'El año lectivo no existe.');
      return [];
    }
    const courses = await this.prisma.course.findMany({
      where: { academicYearId: year.id },
      include: courseInclude,
      orderBy: [{ gradeLevel: { order: 'asc' } }, { section: 'asc' }],
    });
    return courses.map((course) => this.serialize(course));
  }

  async get(institutionId: string, id: string) {
    return this.serialize(await this.findOwned(institutionId, id));
  }

  /**
   * Reemplaza la carga horaria del curso. Una materia que ya tiene tareas,
   * notas o clases firmadas no se puede quitar: se perdería ese historial.
   */
  async setSubjects(institutionId: string, courseId: string, items: CourseSubjectItemDto[]) {
    const course = await this.findOwned(institutionId, courseId);
    if (course.academicYear.isClosed) throw invalid('YEAR_CLOSED', 'El año lectivo está cerrado.');

    const subjectIds = items.map((item) => item.subjectId);
    if (new Set(subjectIds).size !== subjectIds.length) {
      throw invalid('DUPLICATE_SUBJECT', 'Una materia aparece más de una vez.');
    }
    const subjects = await this.prisma.subject.findMany({
      where: { id: { in: subjectIds }, institutionId, isActive: true },
    });
    const missing = subjectIds.filter((id) => !subjects.some((s) => s.id === id));
    if (missing.length > 0) {
      throw invalid('SUBJECTS_NOT_FOUND', 'Hay materias que no existen o están inactivas.', { missing });
    }
    await this.assertTeachers(institutionId, [...new Set(items.map((item) => item.teacherId))]);

    const current = await this.prisma.courseSubject.findMany({
      where: { courseId },
      include: { subject: true, _count: { select: { assignments: true, gradeItems: true, lessonSessions: true } } },
    });
    const toRemove = current.filter((cs) => !subjectIds.includes(cs.subjectId));
    const inUse = toRemove.filter((cs) => cs._count.assignments + cs._count.gradeItems + cs._count.lessonSessions > 0);
    if (inUse.length > 0) {
      throw new AppException(409, 'SUBJECT_IN_USE', 'No se puede quitar una materia que ya tiene actividad.', {
        subjects: inUse.map((cs) => cs.subject.name),
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.courseSubject.deleteMany({ where: { id: { in: toRemove.map((cs) => cs.id) } } });
      for (const item of items) {
        await tx.courseSubject.upsert({
          where: { courseId_subjectId: { courseId, subjectId: item.subjectId } },
          update: { teacherId: item.teacherId, weeklyHours: item.weeklyHours },
          create: { courseId, ...item },
        });
      }
    });
    return this.get(institutionId, courseId);
  }

  async enroll(institutionId: string, courseId: string, studentIds: string[]) {
    const course = await this.findOwned(institutionId, courseId);
    if (course.academicYear.isClosed) throw invalid('YEAR_CLOSED', 'El año lectivo está cerrado.');

    const students = await this.prisma.studentProfile.findMany({
      where: { id: { in: studentIds }, user: { institutionId, deletedAt: null } },
      include: { user: true },
    });
    const missing = studentIds.filter((id) => !students.some((s) => s.id === id));
    if (missing.length > 0) throw invalid('STUDENTS_NOT_FOUND', 'Hay estudiantes que no existen.', { missing });

    // Un estudiante solo puede estar matriculado en un curso por año lectivo.
    const elsewhere = await this.prisma.enrollment.findMany({
      where: {
        studentId: { in: studentIds },
        status: 'ACTIVE',
        courseId: { not: courseId },
        course: { academicYearId: course.academicYearId },
      },
      include: { course: { include: { gradeLevel: true } }, student: { include: { user: true } } },
    });
    if (elsewhere.length > 0) {
      throw new AppException(409, 'ALREADY_ENROLLED', 'Hay estudiantes matriculados en otro curso este año.', {
        students: elsewhere.map((e) => ({
          studentId: e.studentId,
          name: `${e.student.user.lastName}, ${e.student.user.firstName}`,
          course: `${e.course.gradeLevel.name} ${e.course.section}`,
        })),
      });
    }

    const existing = await this.prisma.enrollment.findMany({ where: { courseId, studentId: { in: studentIds } } });
    const newIds = studentIds.filter((id) => !existing.some((e) => e.studentId === id));
    const active = course._count.enrollments;
    if (course.capacity !== null && active + newIds.length > course.capacity) {
      throw invalid('COURSE_FULL', `El curso tiene cupo para ${course.capacity} estudiantes.`, {
        capacity: course.capacity,
        enrolled: active,
        requested: newIds.length,
      });
    }

    await this.prisma.enrollment.createMany({ data: newIds.map((studentId) => ({ studentId, courseId })) });
    return { enrolled: newIds.length, alreadyEnrolled: existing.length, totalActive: active + newIds.length };
  }

  /** Nómina del curso. Solo la ven el director y los docentes vinculados al curso. */
  async students(user: AuthUser, courseId: string) {
    const course = await this.findOwned(user.institutionId, courseId);
    const isLinkedTeacher =
      course.tutorId === user.id || course.courseSubjects.some((cs) => cs.teacherId === user.id);
    if (!user.permissions.includes('academic:manage') && !isLinkedTeacher) {
      throw new AppException(403, 'FORBIDDEN', 'Solo puedes ver la nómina de tus propios cursos.');
    }

    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId, status: 'ACTIVE', student: { user: { deletedAt: null } } },
      include: { student: { include: { user: true } } },
      orderBy: [{ student: { user: { lastName: 'asc' } } }, { student: { user: { firstName: 'asc' } } }],
    });
    return enrollments.map((enrollment) => ({
      enrollmentId: enrollment.id,
      studentId: enrollment.studentId,
      userId: enrollment.student.userId,
      firstName: enrollment.student.user.firstName,
      lastName: enrollment.student.user.lastName,
      studentCode: enrollment.student.studentCode,
      enrolledAt: enrollment.enrolledAt,
    }));
  }

  private async assertTeachers(institutionId: string, userIds: string[]): Promise<void> {
    const teachers = await this.prisma.user.findMany({
      where: { id: { in: userIds }, institutionId, deletedAt: null, roles: { some: { role: { code: 'TEACHER' } } } },
      select: { id: true },
    });
    const notTeachers = userIds.filter((id) => !teachers.some((t) => t.id === id));
    if (notTeachers.length > 0) {
      throw invalid('NOT_A_TEACHER', 'Hay usuarios que no existen o no son docentes.', { userIds: notTeachers });
    }
  }

  private async findOwned(institutionId: string, id: string): Promise<CourseWithDetails> {
    const course = await this.prisma.course.findFirst({
      where: { id, academicYear: { institutionId } },
      include: courseInclude,
    });
    if (!course) throw new AppException(404, 'COURSE_NOT_FOUND', 'El curso no existe.');
    return course;
  }

  private serialize(course: CourseWithDetails) {
    return {
      id: course.id,
      name: `${course.gradeLevel.name} ${course.section}`,
      section: course.section,
      capacity: course.capacity,
      enrolled: course._count.enrollments,
      academicYear: { id: course.academicYear.id, name: course.academicYear.name },
      gradeLevel: { id: course.gradeLevel.id, name: course.gradeLevel.name, levelCode: course.gradeLevel.levelCode },
      tutor: course.tutor ? person(course.tutor) : null,
      subjects: course.courseSubjects.map((cs) => ({
        courseSubjectId: cs.id,
        subject: { id: cs.subject.id, code: cs.subject.code, name: cs.subject.name },
        teacher: person(cs.teacher),
        weeklyHours: cs.weeklyHours,
      })),
    };
  }
}
