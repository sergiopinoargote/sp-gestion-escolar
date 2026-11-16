import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/app.exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { hashPassword } from '../auth/password';
import type { CreateInstitutionDto } from './dto/platform.dto';

/**
 * La institución interna de la plataforma lleva settings.platform = true y no
 * aparece en los listados. Se filtra en código: en SQL, NOT sobre una ruta JSON
 * ausente da NULL y descartaría todas las demás instituciones.
 */
const isPlatform = (settings: Prisma.JsonValue) =>
  typeof settings === 'object' && settings !== null && !Array.isArray(settings) && settings.platform === true;

@Injectable()
export class PlatformService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Instituciones con su director y conteos. Los conteos se agregan en la base de datos: cargar todos los
   * usuarios de todas las instituciones para contarlos en memoria crecía con cada estudiante matriculado.
   */
  async list() {
    const [institutions, directors, counts] = await Promise.all([
      this.prisma.institution.findMany({
        include: {
          countryConfig: true,
          academicYears: { where: { isCurrent: true }, select: { name: true, _count: { select: { courses: true } } } },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.user.findMany({
        where: { deletedAt: null, roles: { some: { role: { code: 'DIRECTOR' } } } },
        select: { institutionId: true, firstName: true, lastName: true, email: true },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      }),
      this.prisma.$queryRaw<{ institutionId: string; code: string; total: number }[]>`
        SELECT u."institutionId", r.code::text AS code, count(*)::int AS total
        FROM users u
        JOIN user_roles ur ON ur."userId" = u.id
        JOIN roles r ON r.id = ur."roleId"
        WHERE u."deletedAt" IS NULL AND r.code IN ('TEACHER', 'STUDENT')
        GROUP BY u."institutionId", r.code`,
    ]);
    const count = (institutionId: string, code: string) =>
      counts.find((c) => c.institutionId === institutionId && c.code === code)?.total ?? 0;

    return institutions.filter((institution) => !isPlatform(institution.settings)).map((institution) => {
      const year = institution.academicYears[0];
      return {
        id: institution.id,
        name: institution.name,
        city: institution.city,
        officialCode: institution.officialCode,
        countryCode: institution.countryConfig.countryCode,
        countryName: institution.countryConfig.name,
        currentYear: year?.name ?? null,
        courses: year?._count.courses ?? 0,
        teachers: count(institution.id, 'TEACHER'),
        students: count(institution.id, 'STUDENT'),
        directors: directors
          .filter((d) => d.institutionId === institution.id)
          .map((d) => ({ name: `${d.firstName} ${d.lastName}`, email: d.email })),
        createdAt: institution.createdAt,
      };
    });
  }


  /** Crea una institución con su director, que ya puede iniciar sesión. */
  async create(dto: CreateInstitutionDto) {
    const countryConfig = await this.prisma.countryConfig.findFirst({
      where: { countryCode: dto.countryCode, isActive: true },
      orderBy: { version: 'desc' },
    });
    if (!countryConfig) throw new AppException(422, 'COUNTRY_NOT_AVAILABLE', 'Ese país no tiene un perfil activo.');
    const directorRole = await this.prisma.role.findUniqueOrThrow({ where: { code: 'DIRECTOR' } });
    const passwordHash = await hashPassword(dto.director.password);

    try {
      const institution = await this.prisma.$transaction(async (tx) => {
        const created = await tx.institution.create({
          data: {
            countryConfigId: countryConfig.id,
            name: dto.name.trim(),
            officialCode: dto.officialCode?.trim() || null,
            city: dto.city?.trim() || null,
          },
        });
        await tx.user.create({
          data: {
            institutionId: created.id,
            email: dto.director.email.trim().toLowerCase(),
            firstName: dto.director.firstName.trim(),
            lastName: dto.director.lastName.trim(),
            passwordHash,
            status: 'ACTIVE',
            roles: { create: { roleId: directorRole.id } },
          },
        });
        return created;
      });
      return (await this.list()).find((i) => i.id === institution.id);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException(409, 'DUPLICATE', 'Ya existe un registro con esos datos.');
      }
      throw error;
    }
  }

  async assertManageable(institutionId: string, homeInstitutionId: string): Promise<void> {
    if (institutionId === homeInstitutionId) return;
    const institution = await this.prisma.institution.findUnique({ where: { id: institutionId } });
    if (!institution || isPlatform(institution.settings)) throw new AppException(404, 'INSTITUTION_NOT_FOUND', 'La institución no existe.');
  }
}
