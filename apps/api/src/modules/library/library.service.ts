import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { env } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService } from '../access/access.service';
import type { CreateLibraryResourceDto, LibraryQueryDto, LibraryUnitDto, UpdateLibraryResourceDto } from './dto/library.dto';
import { FILE_LINK_TTL_MS, signFileLink, verifyFileLink } from './library-link';
import { visibleResourceWhere } from './library-visibility';

/** Archivo recibido por multer en disco (carpeta temporal). */
export interface DiskUpload {
  originalname: string;
  size: number;
  path: string;
}

const invalid = (code: string, message: string, details?: unknown) => new AppException(422, code, message, details);
const notFound = () => new AppException(404, 'RESOURCE_NOT_FOUND', 'El recurso de la biblioteca no existe.');

const resourceInclude = {
  gradeLevel: { select: { id: true, name: true, order: true } },
  subject: { select: { id: true, name: true } },
  courseSubject: { select: { id: true, course: { select: { section: true, gradeLevel: { select: { name: true } } } } } },
  file: { select: { id: true, fileName: true, sizeBytes: true } },
  uploadedBy: { select: { id: true, firstName: true, lastName: true } },
  units: { orderBy: { number: 'asc' } },
} satisfies Prisma.LibraryResourceInclude;
type ResourceWithDetails = Prisma.LibraryResourceGetPayload<{ include: typeof resourceInclude }>;

export const libraryTmpDir = () => join(env.uploadDir, 'tmp');

@Injectable()
export class LibraryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  /** Guarda un PDF de la biblioteca. multer ya lo dejó en disco; aquí se valida y se mueve. */
  async uploadFile(user: AuthUser, file: DiskUpload | undefined) {
    if (!file || file.size === 0) {
      if (file) await rm(file.path, { force: true });
      throw new AppException(400, 'FILE_REQUIRED', 'Adjunta un archivo PDF en el campo "file".');
    }
    try {
      const handle = await open(file.path, 'r');
      const head = Buffer.alloc(4);
      await handle.read(head, 0, 4, 0);
      await handle.close();
      if (head.toString('latin1') !== '%PDF') {
        throw new AppException(415, 'UNSUPPORTED_FILE_TYPE', 'La biblioteca solo acepta archivos PDF.');
      }

      const decoded = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const fileName = basename(decoded).replace(/[\u0000-\u001f\u007f/\\]/g, '').slice(0, 150) || 'libro.pdf';
      const storageKey = `${user.institutionId}/${randomUUID()}.pdf`;
      await mkdir(join(env.uploadDir, user.institutionId), { recursive: true });
      await rename(file.path, join(env.uploadDir, storageKey));

      const asset = await this.prisma.fileAsset.create({
        data: {
          institutionId: user.institutionId,
          uploaderId: user.id,
          storageKey,
          fileName,
          mimeType: 'application/pdf',
          sizeBytes: file.size,
        },
      });
      return { id: asset.id, fileName: asset.fileName, sizeBytes: asset.sizeBytes };
    } finally {
      await rm(file.path, { force: true });
    }
  }

  async create(user: AuthUser, dto: CreateLibraryResourceDto) {
    if (dto.rightsConfirmed !== true) {
      throw invalid('RIGHTS_NOT_CONFIRMED', 'Confirma que la institución tiene derecho a usar este material.');
    }
    this.assertUnits(dto.units, dto.pageCount ?? null);
    const scope = await this.resolveScope(user, dto);

    const file = await this.prisma.fileAsset.findFirst({
      where: {
        id: dto.fileId,
        institutionId: user.institutionId,
        uploaderId: user.id,
        mimeType: 'application/pdf',
        libraryResource: null,
      },
    });
    if (!file) throw invalid('FILE_NOT_AVAILABLE', 'El archivo no existe, no lo subiste tú o ya pertenece a otro libro.');

    const created = await this.prisma.libraryResource.create({
      data: {
        institutionId: user.institutionId,
        kind: dto.kind,
        title: dto.title.trim(),
        publisher: dto.publisher?.trim() || null,
        edition: dto.edition?.trim() || null,
        pageCount: dto.pageCount ?? null,
        fileId: file.id,
        uploadedById: user.id,
        rightsConfirmed: true,
        ...scope,
        units: { create: dto.units.map((u) => ({ ...u, title: u.title.trim() })) },
      },
      include: resourceInclude,
    });
    return this.serialize(user, created);
  }

  async update(user: AuthUser, id: string, dto: UpdateLibraryResourceDto) {
    const resource = await this.findVisible(user, id);
    this.assertCanEdit(user, resource);
    if (dto.units) this.assertUnits(dto.units, dto.pageCount ?? resource.pageCount);
    else if (dto.pageCount !== undefined) this.assertUnits(resource.units, dto.pageCount);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.units) {
        await tx.libraryUnit.deleteMany({ where: { resourceId: id } });
        await tx.libraryUnit.createMany({ data: dto.units.map((u) => ({ ...u, title: u.title.trim(), resourceId: id })) });
      }
      return tx.libraryResource.update({
        where: { id },
        data: {
          kind: dto.kind,
          title: dto.title?.trim(),
          publisher: dto.publisher === undefined ? undefined : dto.publisher.trim() || null,
          edition: dto.edition === undefined ? undefined : dto.edition.trim() || null,
          pageCount: dto.pageCount,
        },
        include: resourceInclude,
      });
    });
    return this.serialize(user, updated);
  }

  async archive(user: AuthUser, id: string): Promise<void> {
    const resource = await this.findVisible(user, id);
    this.assertCanEdit(user, resource);
    await this.prisma.libraryResource.update({ where: { id }, data: { isActive: false } });
  }

  async list(user: AuthUser, query: LibraryQueryDto) {
    const visible = await visibleResourceWhere(this.prisma, user, this.access.isDirector(user));
    const resources = await this.prisma.libraryResource.findMany({
      where: {
        AND: [visible],
        isActive: true,
        kind: query.kind,
        gradeLevelId: query.gradeLevelId,
        subjectId: query.subjectId,
      },
      include: resourceInclude,
      orderBy: [{ gradeLevel: { order: 'asc' } }, { title: 'asc' }],
    });
    return resources.map((r) => this.serialize(user, r));
  }

  async detail(user: AuthUser, id: string) {
    return this.serialize(user, await this.findVisible(user, id));
  }

  /** Enlace temporal para el lector (iframe), que no puede enviar el token de acceso. */
  async link(user: AuthUser, id: string) {
    const resource = await this.findVisible(user, id);
    const expiresAt = new Date(Date.now() + FILE_LINK_TTL_MS);
    return { url: `/api/v1/library/files/${signFileLink(resource.id, user.id, expiresAt)}`, expiresAt };
  }

  /** Resuelve un enlace firmado al archivo en disco. */
  async openLink(token: string) {
    const { resourceId } = verifyFileLink(token);
    const resource = await this.prisma.libraryResource.findFirst({
      where: { id: resourceId, isActive: true },
      include: { file: true },
    });
    if (!resource) throw notFound();
    const path = join(env.uploadDir, resource.file.storageKey);
    if (!existsSync(path)) throw new AppException(404, 'FILE_NOT_FOUND', 'El archivo ya no está disponible.');
    return { path, size: resource.file.sizeBytes, fileName: resource.file.fileName };
  }

  // ------------------------------------------------------------------ helpers

  private async findVisible(user: AuthUser, id: string): Promise<ResourceWithDetails> {
    const visible = await visibleResourceWhere(this.prisma, user, this.access.isDirector(user));
    const resource = await this.prisma.libraryResource.findFirst({
      where: { id, isActive: true, AND: [visible] },
      include: resourceInclude,
    });
    if (!resource) throw notFound();
    return resource;
  }

  private canEdit(user: AuthUser, resource: { uploadedById: string }): boolean {
    return user.permissions.includes('library:manage') || resource.uploadedById === user.id;
  }

  private assertCanEdit(user: AuthUser, resource: { uploadedById: string }): void {
    if (!this.canEdit(user, resource)) {
      throw new AppException(403, 'FORBIDDEN', 'Solo quien subió el material o la dirección pueden modificarlo.');
    }
  }

  /** Dirección: grado + materia, o una clase. Docente: una clase propia (de ella salen grado y materia). */
  private async resolveScope(user: AuthUser, dto: CreateLibraryResourceDto) {
    const manager = user.permissions.includes('library:manage');
    if (dto.courseSubjectId) {
      const cs = await this.prisma.courseSubject.findFirst({
        where: { id: dto.courseSubjectId, course: { academicYear: { institutionId: user.institutionId } } },
        include: { course: { select: { gradeLevelId: true } } },
      });
      if (!cs) throw new AppException(404, 'COURSE_SUBJECT_NOT_FOUND', 'La materia del curso no existe.');
      if (!manager && cs.teacherId !== user.id) {
        throw new AppException(403, 'FORBIDDEN', 'Solo puedes subir material para tus propias clases.');
      }
      return { courseSubjectId: cs.id, gradeLevelId: cs.course.gradeLevelId, subjectId: cs.subjectId };
    }
    if (!manager || !dto.gradeLevelId || !dto.subjectId) {
      throw invalid(
        'LIBRARY_SCOPE_REQUIRED',
        manager ? 'Indica el grado y la materia del libro, o una clase.' : 'Indica para cuál de tus clases es este material.',
      );
    }
    const [grade, subject] = await Promise.all([
      this.prisma.gradeLevel.count({ where: { id: dto.gradeLevelId, institutionId: user.institutionId } }),
      this.prisma.subject.count({ where: { id: dto.subjectId, institutionId: user.institutionId } }),
    ]);
    if (!grade) throw new AppException(404, 'GRADE_LEVEL_NOT_FOUND', 'El grado no existe.');
    if (!subject) throw new AppException(404, 'SUBJECT_NOT_FOUND', 'La materia no existe.');
    return { courseSubjectId: null, gradeLevelId: dto.gradeLevelId, subjectId: dto.subjectId };
  }

  private assertUnits(units: Pick<LibraryUnitDto, 'number' | 'startPage' | 'endPage'>[], pageCount: number | null): void {
    const numbers = new Set<number>();
    units.forEach((unit, index) => {
      const problem =
        numbers.has(unit.number) ? 'número de unidad repetido'
        : unit.startPage > unit.endPage ? 'la página inicial es mayor que la final'
        : pageCount !== null && unit.endPage > pageCount ? `el libro tiene ${pageCount} páginas`
        : null;
      if (problem) throw invalid('INVALID_UNITS', `Unidad ${unit.number}: ${problem}.`, { index });
      numbers.add(unit.number);
    });
  }

  private serialize(user: AuthUser, r: ResourceWithDetails) {
    return {
      id: r.id,
      kind: r.kind,
      title: r.title,
      publisher: r.publisher,
      edition: r.edition,
      pageCount: r.pageCount,
      gradeLevel: r.gradeLevel ? { id: r.gradeLevel.id, name: r.gradeLevel.name } : null,
      subject: r.subject,
      courseSubject: r.courseSubject
        ? { id: r.courseSubject.id, course: `${r.courseSubject.course.gradeLevel.name} ${r.courseSubject.course.section}` }
        : null,
      file: r.file,
      units: r.units.map((u) => ({ number: u.number, title: u.title, startPage: u.startPage, endPage: u.endPage })),
      uploadedBy: { id: r.uploadedBy.id, name: `${r.uploadedBy.firstName} ${r.uploadedBy.lastName}` },
      createdAt: r.createdAt,
      canEdit: this.canEdit(user, r),
    };
  }
}
