import { Injectable } from '@nestjs/common';
import { assertValidConfig } from '@sge/grading-engine';
import { AppException } from '../../common/app.exception';
import { MemoryCache } from '../../infrastructure/cache/memory-cache';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { CountryProfile } from './country-profile';

type Json = Record<string, unknown>;

const isPlainObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Congela un objeto y todo lo que contiene: lo que vive en la caché se comparte entre peticiones. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value as Json)) deepFreeze(inner);
  }
  return value;
}

/** Mezcla profunda: los ajustes de la institución sobrescriben el perfil del país. */
export function deepMerge<T>(base: T, override: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(override)) return (override === undefined ? base : override) as T;
  const result: Json = { ...base };
  for (const [key, value] of Object.entries(override)) {
    result[key] = deepMerge((base as Json)[key], value);
  }
  return result as T;
}

/**
 * Perfil del país y ajustes de la institución: se leen en casi todas las peticiones y solo cambian con el
 * seed o al configurar una institución. Se guardan 10 minutos; `invalidateInstitution` los descarta antes.
 */
export const REFERENCE_TTL_MS = 10 * 60 * 1000;
export const institutionKey = (institutionId: string) => `institution:${institutionId}:`;

@Injectable()
export class CountryConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: MemoryCache,
  ) {}

  /** Perfiles activos, para elegir país al crear una institución. */
  async list() {
    const configs = await this.cache.getOrLoad('country-configs:active', REFERENCE_TTL_MS, () =>
      this.prisma.countryConfig.findMany({
        where: { isActive: true },
        orderBy: [{ countryCode: 'asc' }, { version: 'desc' }],
      }),
    );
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
    return this.cache.getOrLoad(`${institutionKey(institutionId)}profile`, REFERENCE_TTL_MS, async () => {
      const institution = await this.prisma.institution.findUnique({
        where: { id: institutionId },
        include: { countryConfig: true },
      });
      if (!institution) throw new AppException(404, 'INSTITUTION_NOT_FOUND', 'La institución no existe.');

      const profile = deepMerge(institution.countryConfig.config as unknown as CountryProfile, institution.settings);
      assertValidConfig(profile.grading);
      return deepFreeze({ institution, countryConfig: institution.countryConfig, profile });
    });
  }

  /** Llamar después de cambiar los ajustes o el perfil de una institución. */
  invalidateInstitution(institutionId: string): void {
    this.cache.deletePrefix(institutionKey(institutionId));
  }

  /** Llamar después de cambiar un perfil de país: afecta a todas sus instituciones. */
  invalidateAll(): void {
    this.cache.deletePrefix('institution:');
    this.cache.delete('country-configs:active');
  }
}
