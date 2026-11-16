import { Injectable } from '@nestjs/common';
import { Prisma, type RoleCode } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AppException } from '../../common/app.exception';
import { parseDateOnly, toDateOnly } from '../../common/dates';
import { paginated } from '../../common/pagination';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { hashPassword } from '../auth/password';
import type { CreateUserDto, GuardianInputDto, ListUsersQueryDto, UpdateUserDto } from './dto/user.dto';

const userInclude = {
  roles: { include: { role: true } },
  studentProfile: { include: { guardians: { include: { guardian: true } } } },
  guardianOf: { include: { student: { include: { user: true } } } },
} satisfies Prisma.UserInclude;

type UserWithProfile = Prisma.UserGetPayload<{ include: typeof userInclude }>;
type Tx = Prisma.TransactionClient;

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);
const normalizeEmail = (email: string) => email.trim().toLowerCase();
/** Hash de una clave aleatoria que nadie conoce: la cuenta existe pero no puede entrar. */
const unusablePassword = () => hashPassword(randomBytes(32).toString('hex'));

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(institutionId: string, dto: CreateUserDto) {
    if (dto.role !== 'STUDENT' && (dto.student || dto.guardians)) {
      throw invalid('NOT_A_STUDENT', 'Los datos de estudiante y representantes solo aplican al rol STUDENT.');
    }
    const guardians = this.checkGuardians(dto.guardians ?? [], normalizeEmail(dto.email));
    const birthDate = dto.student?.birthDate ? parseDateOnly(dto.student.birthDate, 'nacimiento') : null;
    const passwordHash = dto.password ? await hashPassword(dto.password) : await unusablePassword();
    const guardianPasswordHash = guardians.length > 0 ? await unusablePassword() : '';

    const id = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          institutionId,
          email: normalizeEmail(dto.email),
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          nationalId: dto.nationalId?.trim() || null,
          phone: dto.phone?.trim() || null,
          passwordHash,
          status: dto.password ? 'ACTIVE' : 'INVITED',
        },
      });
      await this.grantRole(tx, user.id, dto.role);

      if (dto.role === 'STUDENT') {
        const profile = await tx.studentProfile.create({
          data: { userId: user.id, studentCode: dto.student?.studentCode?.trim() || null, birthDate },
        });
        for (const guardian of guardians) {
          await this.linkGuardian(tx, institutionId, profile.id, guardian, guardianPasswordHash);
        }
      }
      return user.id;
    });

    return this.get(institutionId, id);
  }

  async list(institutionId: string, query: ListUsersQueryDto) {
    const q = query.q?.trim();
    const where: Prisma.UserWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.role ? { roles: { some: { role: { code: query.role as RoleCode } } } } : {}),
      ...(q
        ? {
            OR: [
              { firstName: { contains: q, mode: 'insensitive' } },
              { lastName: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
              { nationalId: { contains: q } },
            ],
          }
        : {}),
    };
    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: userInclude,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginated(users.map((user) => this.serialize(user)), total, query);
  }

  async get(institutionId: string, id: string) {
    return this.serialize(await this.findOwned(institutionId, id));
  }

  async update(institutionId: string, id: string, dto: UpdateUserDto) {
    const user = await this.findOwned(institutionId, id);
    if (dto.student && !user.studentProfile) {
      throw invalid('NOT_A_STUDENT', 'Este usuario no tiene perfil de estudiante.');
    }
    if (dto.status === 'ACTIVE' && user.status === 'INVITED' && !dto.password) {
      throw invalid('ACCOUNT_NOT_ACTIVATED', 'La cuenta aún no tiene contraseña; asígnale una para activarla.');
    }
    const passwordHash = dto.password ? await hashPassword(dto.password) : undefined;
    // Asignar contraseña a una cuenta invitada la activa, salvo que se pida suspenderla.
    const status = dto.status ?? (dto.password && user.status === 'INVITED' ? 'ACTIVE' : undefined);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          firstName: dto.firstName?.trim(),
          lastName: dto.lastName?.trim(),
          nationalId: dto.nationalId?.trim(),
          phone: dto.phone?.trim(),
          status,
          passwordHash,
        },
      });
      if (passwordHash) await this.revokeSessions(tx, id);
      if (dto.student) {
        await tx.studentProfile.update({
          where: { userId: id },
          data: {
            studentCode: dto.student.studentCode?.trim(),
            birthDate: dto.student.birthDate ? parseDateOnly(dto.student.birthDate, 'nacimiento') : undefined,
          },
        });
      }
      // Suspender una cuenta cierra también sus sesiones abiertas.
      if (dto.status === 'SUSPENDED') await this.revokeSessions(tx, id);
    });
    return this.get(institutionId, id);
  }

  /** Baja lógica: la cuenta deja de existir para la API, pero su historial académico se conserva. */
  async remove(institutionId: string, id: string, actingUserId: string): Promise<void> {
    if (id === actingUserId) throw invalid('CANNOT_DELETE_SELF', 'No puedes eliminar tu propia cuenta.');
    await this.findOwned(institutionId, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { deletedAt: new Date(), status: 'SUSPENDED' } });
      await this.revokeSessions(tx, id);
    });
  }

  /** Reemplaza el conjunto de representantes de un estudiante. */
  async setGuardians(institutionId: string, studentId: string, inputs: GuardianInputDto[]) {
    const profile = await this.prisma.studentProfile.findFirst({
      where: { id: studentId, user: { institutionId, deletedAt: null } },
      include: { user: true },
    });
    if (!profile) throw new AppException(404, 'STUDENT_NOT_FOUND', 'El estudiante no existe.');

    const guardians = this.checkGuardians(inputs, profile.user.email);
    const passwordHash = await unusablePassword();
    const emails = guardians.map((g) => normalizeEmail(g.email));

    await this.prisma.$transaction(async (tx) => {
      await tx.guardianStudent.deleteMany({ where: { studentId, guardian: { email: { notIn: emails } } } });
      for (const guardian of guardians) {
        await this.linkGuardian(tx, institutionId, studentId, guardian, passwordHash);
      }
    });
    return this.get(institutionId, profile.userId);
  }

  private checkGuardians(guardians: GuardianInputDto[], studentEmail: string): GuardianInputDto[] {
    const emails = guardians.map((g) => normalizeEmail(g.email));
    if (new Set(emails).size !== emails.length) {
      throw invalid('DUPLICATE_GUARDIAN', 'Hay un representante repetido en la lista.');
    }
    if (emails.includes(studentEmail)) {
      throw invalid('GUARDIAN_IS_STUDENT', 'Un estudiante no puede ser su propio representante.');
    }
    if (guardians.filter((g) => g.isPrimary).length > 1) {
      throw invalid('MULTIPLE_PRIMARY_GUARDIANS', 'Solo puede haber un representante principal.');
    }
    return guardians;
  }

  /** Vincula un representante; si su correo ya existe en la institución, reutiliza esa cuenta. */
  private async linkGuardian(
    tx: Tx,
    institutionId: string,
    studentId: string,
    input: GuardianInputDto,
    passwordHash: string,
  ): Promise<void> {
    const email = normalizeEmail(input.email);
    const existing = await tx.user.findUnique({ where: { institutionId_email: { institutionId, email } } });
    if (existing?.deletedAt) {
      throw invalid('GUARDIAN_DELETED', `La cuenta ${email} fue eliminada y no puede vincularse.`);
    }
    const guardian =
      existing ??
      (await tx.user.create({
        data: {
          institutionId,
          email,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          phone: input.phone?.trim() || null,
          passwordHash,
          status: 'INVITED',
        },
      }));
    await this.grantRole(tx, guardian.id, 'GUARDIAN');

    const link = {
      relationship: input.relationship.trim(),
      isPrimary: input.isPrimary ?? false,
      canJustify: input.canJustify ?? true,
    };
    await tx.guardianStudent.upsert({
      where: { guardianId_studentId: { guardianId: guardian.id, studentId } },
      update: link,
      create: { guardianId: guardian.id, studentId, ...link },
    });
  }

  private async grantRole(tx: Tx, userId: string, code: string): Promise<void> {
    const role = await tx.role.findUniqueOrThrow({ where: { code: code as RoleCode } });
    await tx.userRole.upsert({
      where: { userId_roleId: { userId, roleId: role.id } },
      update: {},
      create: { userId, roleId: role.id },
    });
  }

  private async revokeSessions(tx: Tx, userId: string): Promise<void> {
    await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  /** Un id de otra institución, o de una cuenta eliminada, se trata como inexistente. */
  private async findOwned(institutionId: string, id: string): Promise<UserWithProfile> {
    const user = await this.prisma.user.findFirst({
      where: { id, institutionId, deletedAt: null },
      include: userInclude,
    });
    if (!user) throw new AppException(404, 'USER_NOT_FOUND', 'El usuario no existe.');
    return user;
  }

  private serialize(user: UserWithProfile) {
    const profile = user.studentProfile;
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      nationalId: user.nationalId,
      phone: user.phone,
      status: user.status,
      roles: user.roles.map(({ role }) => role.code as string),
      lastLoginAt: user.lastLoginAt,
      ...(profile
        ? {
            student: {
              studentId: profile.id,
              studentCode: profile.studentCode,
              birthDate: profile.birthDate ? toDateOnly(profile.birthDate) : null,
              guardians: profile.guardians
                .filter((link) => link.guardian.deletedAt === null)
                .map((link) => ({
                  userId: link.guardianId,
                  firstName: link.guardian.firstName,
                  lastName: link.guardian.lastName,
                  email: link.guardian.email,
                  relationship: link.relationship,
                  isPrimary: link.isPrimary,
                  canJustify: link.canJustify,
                })),
            },
          }
        : {}),
      ...(user.guardianOf.length > 0
        ? {
            guardianOf: user.guardianOf
              .filter((link) => link.student.user.deletedAt === null)
              .map((link) => ({
                studentId: link.studentId,
                firstName: link.student.user.firstName,
                lastName: link.student.user.lastName,
                relationship: link.relationship,
              })),
          }
        : {}),
    };
  }
}
