import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { AppException } from '../../common/app.exception';
import { env } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CountryConfigService } from '../country-config/country-config.service';
import { hashPassword, verifyPassword } from './password';

const userInclude = {
  roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
  institution: { include: { countryConfig: true } },
} satisfies Prisma.UserInclude;

type UserWithAccess = Prisma.UserGetPayload<{ include: typeof userInclude }>;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const invalidCredentials = () =>
  new AppException(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.');
const invalidRefresh = () =>
  new AppException(401, 'REFRESH_INVALID', 'La sesión ya no es válida. Inicia sesión de nuevo.');

@Injectable()
export class AuthService {
  /** Hash de relleno para que un correo inexistente tarde lo mismo que uno real. */
  private readonly dummyHash = hashPassword(randomBytes(16).toString('hex'));

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly countryConfigs: CountryConfigService,
  ) {}

  async login(email: string, password: string, userAgent?: string) {
    // El correo es único por institución, así que puede haber más de un candidato.
    const candidates = await this.prisma.user.findMany({
      where: { email: email.trim().toLowerCase(), deletedAt: null, status: 'ACTIVE' },
      include: userInclude,
    });

    let user: UserWithAccess | undefined;
    for (const candidate of candidates) {
      if (await verifyPassword(password, candidate.passwordHash)) {
        user = candidate;
        break;
      }
    }
    if (candidates.length === 0) await verifyPassword(password, await this.dummyHash);
    if (!user) throw invalidCredentials();

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.issueSession(user, userAgent);
  }

  /** Rota el refresh token. Reutilizar uno ya rotado cierra todas las sesiones. */
  async refresh(refreshToken: string | undefined, userAgent?: string) {
    if (!refreshToken) throw invalidRefresh();
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
    if (!stored) throw invalidRefresh();

    if (stored.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw invalidRefresh();
    }
    if (stored.expiresAt < new Date()) throw invalidRefresh();

    const user = await this.prisma.user.findFirst({
      where: { id: stored.userId, deletedAt: null, status: 'ACTIVE' },
      include: userInclude,
    });
    if (!user) throw invalidRefresh();

    await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    return this.issueSession(user, userAgent);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async me(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, status: 'ACTIVE' },
      include: userInclude,
    });
    if (!user) throw new AppException(401, 'UNAUTHORIZED', 'El usuario ya no está activo.');

    const { profile } = await this.countryConfigs.profileForInstitution(user.institutionId);
    return {
      user: this.summarize(user),
      country: {
        countryCode: user.institution.countryConfig.countryCode,
        labels: profile.labels,
        attendanceMode: profile.attendance.mode,
        conduct: profile.conduct,
        grading: { scale: profile.grading.scale, qualitativeBands: profile.grading.qualitativeBands },
      },
    };
  }

  private async issueSession(user: UserWithAccess, userAgent?: string) {
    const summary = this.summarize(user);
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      institutionId: user.institutionId,
      roles: summary.roles,
      permissions: summary.permissions,
    });

    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(refreshToken),
        userAgent: userAgent?.slice(0, 255),
        expiresAt: new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000),
      },
    });

    return { accessToken, expiresIn: env.accessTokenTtlSeconds, refreshToken, user: summary };
  }

  private summarize(user: UserWithAccess) {
    const permissions = new Set<string>();
    for (const { role } of user.roles) {
      for (const { permission } of role.permissions) permissions.add(permission.key);
    }
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles.map(({ role }) => role.code as string),
      permissions: [...permissions].sort(),
      institution: {
        id: user.institution.id,
        name: user.institution.name,
        countryCode: user.institution.countryConfig.countryCode,
        locale: user.institution.countryConfig.locale,
        timezone: user.institution.countryConfig.timezone,
      },
    };
  }
}
