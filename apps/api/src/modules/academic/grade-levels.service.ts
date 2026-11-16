import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/app.exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CountryConfigService } from '../country-config/country-config.service';
import type { CountryProfile } from '../country-config/country-profile';
import type { CreateGradeLevelDto } from './dto/academic.dto';

type Level = CountryProfile['levels'][number];
const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);

function gradeName(level: Level, yearNumber: number, trackCode: string | null): string {
  const trackName = level.tracks?.find((t) => t.code === trackCode)?.name ?? '';
  return level.gradeNameTemplate.replace('{n}', String(yearNumber)).replace('{track}', trackName).trim();
}

@Injectable()
export class GradeLevelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countryConfigs: CountryConfigService,
  ) {}

  list(institutionId: string) {
    return this.prisma.gradeLevel.findMany({
      where: { institutionId },
      orderBy: { order: 'asc' },
      select: { id: true, levelCode: true, name: true, yearNumber: true, track: true, order: true },
    });
  }

  /** Crea los grados que falten según los niveles del país. Repetirlo no duplica nada. */
  async generate(institutionId: string, levelCodes?: string[]) {
    const { profile } = await this.countryConfigs.profileForInstitution(institutionId);
    const unknown = (levelCodes ?? []).filter((code) => !profile.levels.some((l) => l.code === code));
    if (unknown.length > 0) {
      throw invalid('INVALID_LEVEL', 'Hay niveles que no existen en este país.', {
        unknown,
        available: profile.levels.map((l) => l.code),
      });
    }

    const existing = await this.prisma.gradeLevel.findMany({ where: { institutionId } });
    const key = (levelCode: string, year: number, track: string | null) => `${levelCode}|${year}|${track ?? ''}`;
    const present = new Set(existing.map((g) => key(g.levelCode, g.yearNumber, g.track)));

    // El orden recorre el país completo para que no cambie si se genera por partes.
    const toCreate: { institutionId: string; levelCode: string; name: string; yearNumber: number; track: string | null; order: number }[] = [];
    let order = 0;
    for (const level of profile.levels) {
      for (let year = 1; year <= level.years; year += 1) {
        for (const track of level.tracks?.map((t) => t.code) ?? [null]) {
          order += 1;
          const wanted = !levelCodes || levelCodes.includes(level.code);
          if (wanted && !present.has(key(level.code, year, track))) {
            toCreate.push({
              institutionId,
              levelCode: level.code,
              name: gradeName(level, year, track),
              yearNumber: year,
              track,
              order,
            });
          }
        }
      }
    }

    await this.prisma.gradeLevel.createMany({ data: toCreate });
    return { created: toCreate.length, total: existing.length + toCreate.length };
  }

  async create(institutionId: string, dto: CreateGradeLevelDto) {
    const { profile } = await this.countryConfigs.profileForInstitution(institutionId);
    const level = profile.levels.find((l) => l.code === dto.levelCode);
    if (!level) {
      throw invalid('INVALID_LEVEL', `El nivel "${dto.levelCode}" no existe en este país.`, {
        available: profile.levels.map((l) => l.code),
      });
    }
    if (dto.yearNumber > level.years) {
      throw invalid('INVALID_YEAR_NUMBER', `${level.name} tiene ${level.years} años.`);
    }
    const tracks = level.tracks?.map((t) => t.code) ?? [];
    if (tracks.length > 0 ? !dto.track || !tracks.includes(dto.track) : dto.track !== undefined) {
      throw invalid('INVALID_TRACK', `Modalidad no válida para ${level.name}.`, { available: tracks });
    }

    const track = dto.track ?? null;
    const duplicate = await this.prisma.gradeLevel.findFirst({
      where: { institutionId, levelCode: level.code, yearNumber: dto.yearNumber, track },
    });
    if (duplicate) throw new AppException(409, 'DUPLICATE', 'Ese grado ya existe.');

    const last = await this.prisma.gradeLevel.aggregate({ where: { institutionId }, _max: { order: true } });
    return this.prisma.gradeLevel.create({
      data: {
        institutionId,
        levelCode: level.code,
        yearNumber: dto.yearNumber,
        track,
        name: dto.name?.trim() || gradeName(level, dto.yearNumber, track),
        order: (last._max.order ?? 0) + 1,
      },
      select: { id: true, levelCode: true, name: true, yearNumber: true, track: true, order: true },
    });
  }
}
