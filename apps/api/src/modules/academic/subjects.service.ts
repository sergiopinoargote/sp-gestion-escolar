import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/app.exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { CreateSubjectDto, UpdateSubjectDto } from './dto/academic.dto';

const select = { id: true, code: true, name: true, area: true, isActive: true } as const;

@Injectable()
export class SubjectsService {
  constructor(private readonly prisma: PrismaService) {}

  list(institutionId: string) {
    return this.prisma.subject.findMany({ where: { institutionId }, orderBy: { name: 'asc' }, select });
  }

  create(institutionId: string, dto: CreateSubjectDto) {
    return this.prisma.subject.create({
      data: { institutionId, code: dto.code, name: dto.name.trim(), area: dto.area?.trim() || null },
      select,
    });
  }

  async update(institutionId: string, id: string, dto: UpdateSubjectDto) {
    const subject = await this.prisma.subject.findFirst({ where: { id, institutionId } });
    if (!subject) throw new AppException(404, 'SUBJECT_NOT_FOUND', 'La materia no existe.');
    return this.prisma.subject.update({
      where: { id },
      data: { name: dto.name?.trim(), area: dto.area?.trim(), isActive: dto.isActive },
      select,
    });
  }
}
