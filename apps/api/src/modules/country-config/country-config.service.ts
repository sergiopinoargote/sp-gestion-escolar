import { Injectable } from '@nestjs/common';
import { assertValidConfig } from '@sge/grading-engine';
import { AppException } from '../../common/app.exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { CountryProfile } from './country-profile';

type Json = Record<string, unknown>;

const isPlainObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Mezcla profunda: los ajustes de la institución sobrescriben el perfil del país. */
export function deepMerge<T>(base: T, override: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(override)) return (override === undefined ? base : override) as T;
  const result: Json = { ...base };
  for (const [key, value] of Object.entries(override)) {
    result[key] = deepMerge((base as Json)[key], value);
  }
  return result as T;
}

@Injectable()
export class CountryConfigService {
  constructor(private readonly prisma: PrismaService) {}

  /** Perfiles activos, para elegir país al crear una institución. */
  async list() {
    const configs = await this.prisma.countryConfig.findMany({
      where: { isActive: true },
      orderBy: [{ countryCode: 'asc' }, { version: 'desc' }],
    });
    return configs.map((config) => {
      const profile = config.config as unknown as CountryProfile;
      return {
        id: config.id,
        countryCode: config.countryCode,
        version: config.version,
        name: config.name,
        locale: config.locale,
        timezone: config.timezone,
        levels: profile.levels,
        defaultPeriodScheme: profile.defaultPeriodScheme,
        periodSchemes: profile.periodSchemes,
        scale: profile.grading.scale,
      };
    });
  }

  /** Perfil efectivo de una institución: país + sus sobrescrituras, ya validado. */
  async profileForInstitution(institutionId: string) {
    const institution = await this.prisma.institution.findUnique({
      where: { id: institutionId },
      include: { countryConfig: true },
    });
    if (!institution) throw new AppException(404, 'INSTITUTION_NOT_FOUND', 'La institución no existe.');

    const profile = deepMerge(institution.countryConfig.config as unknown as CountryProfile, institution.settings);
    assertValidConfig(profile.grading);
    return { institution, countryConfig: institution.countryConfig, profile };
  }
}
