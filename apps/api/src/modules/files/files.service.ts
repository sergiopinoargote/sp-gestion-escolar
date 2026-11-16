import { Injectable, StreamableFile } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { env } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService, courseTaughtBy } from '../access/access.service';

export interface UploadedFilePayload {
  originalname: string;
  size: number;
  buffer: Buffer;
}

// El tipo se decide por el contenido real del archivo, no por lo que declara el cliente.
const SIGNATURES = [
  { mimeType: 'application/pdf', extension: '.pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  { mimeType: 'image/png', extension: '.png', magic: [0x89, 0x50, 0x4e, 0x47] },
  { mimeType: 'image/jpeg', extension: '.jpg', magic: [0xff, 0xd8, 0xff] },
];

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async upload(user: AuthUser, file: UploadedFilePayload | undefined) {
    if (!file || file.size === 0) throw new AppException(400, 'FILE_REQUIRED', 'Adjunta un archivo en el campo "file".');

    const type = SIGNATURES.find((s) => s.magic.every((byte, index) => file.buffer[index] === byte));
    if (!type) {
      throw new AppException(415, 'UNSUPPORTED_FILE_TYPE', 'Solo se aceptan archivos PDF, PNG o JPG.');
    }

    // multer entrega el nombre en latin1; se recupera el UTF-8 y se descarta cualquier ruta.
    const decoded = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const fileName = basename(decoded).replace(/[\u0000-\u001f\u007f/\\]/g, '').slice(0, 150) || `archivo${type.extension}`;

    const storageKey = `${user.institutionId}/${randomUUID()}${type.extension}`;
    await mkdir(join(env.uploadDir, user.institutionId), { recursive: true });
    await writeFile(join(env.uploadDir, storageKey), file.buffer, { flag: 'wx' });

    const asset = await this.prisma.fileAsset.create({
      data: {
        institutionId: user.institutionId,
        uploaderId: user.id,
        storageKey,
        fileName,
        mimeType: type.mimeType,
        sizeBytes: file.size,
      },
    });
    return { id: asset.id, fileName: asset.fileName, mimeType: asset.mimeType, sizeBytes: asset.sizeBytes };
  }

  async download(user: AuthUser, id: string): Promise<StreamableFile> {
    const asset = await this.prisma.fileAsset.findFirst({ where: { id, institutionId: user.institutionId } });
    if (!asset) throw new AppException(404, 'FILE_NOT_FOUND', 'El archivo no existe.');

    if (asset.uploaderId !== user.id && !this.access.isDirector(user) && !(await this.canRead(user, id))) {
      throw new AppException(403, 'FORBIDDEN', 'No tienes acceso a este archivo.');
    }

    const path = join(env.uploadDir, asset.storageKey);
    if (!existsSync(path)) throw new AppException(404, 'FILE_NOT_FOUND', 'El archivo ya no está disponible.');
    return new StreamableFile(createReadStream(path), {
      type: asset.mimeType,
      length: asset.sizeBytes,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(asset.fileName)}`,
    });
  }

  /** Un archivo ajeno solo se abre a través de aquello a lo que está adjunto. */
  private async canRead(user: AuthUser, fileId: string): Promise<boolean> {
    const taught = courseTaughtBy(user.id);
    // Estudiante matriculado en el curso, o representante de uno.
    const enrolled = {
      enrollments: {
        some: {
          status: 'ACTIVE' as const,
          student: { OR: [{ userId: user.id }, { guardians: { some: { guardianId: user.id } } }] },
        },
      },
    };
    const checks = [
      // Justificativo de un curso que dicta.
      this.prisma.absenceJustification.count({ where: { attachmentId: fileId, enrollment: { course: taught } } }),
      // Material de una tarea: personal del curso, o estudiantes y representantes si está publicada.
      this.prisma.assignmentAttachment.count({
        where: {
          fileId,
          assignment: { OR: [{ courseSubject: { course: taught } }, { publishedAt: { not: null }, courseSubject: { course: enrolled } }] },
        },
      }),
      // Archivo de una entrega: docente del curso o representante del estudiante que entregó.
      this.prisma.submissionFile.count({
        where: {
          fileId,
          submission: {
            status: { not: 'DRAFT' },
            OR: [
              { assignment: { courseSubject: { course: taught } } },
              { enrollment: { student: { guardians: { some: { guardianId: user.id } } } } },
            ],
          },
        },
      }),
    ];
    return (await Promise.all(checks)).some((count) => count > 0);
  }
}
