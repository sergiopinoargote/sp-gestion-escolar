import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import { AppException } from '../../common/app.exception';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { env } from '../../config/env';
import { CreateLibraryResourceDto, LibraryQueryDto, UpdateLibraryResourceDto } from './dto/library.dto';
import { type DiskUpload, LibraryService, libraryTmpDir } from './library.service';

// Los libros pesan decenas de MB: multer los escribe directo en disco (`dest`), nunca enteros en memoria.

/** "bytes=inicio-fin" → rango válido dentro del archivo, o null si no se puede servir. */
function parseRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === '' && match[2] === '')) return null;
  let start: number;
  let end: number;
  if (match[1] === '') {
    start = Math.max(size - Number(match[2]), 0); // sufijo: los últimos N bytes
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  return start <= end && start < size ? { start, end } : null;
}

@Controller()
export class LibraryController {
  constructor(private readonly service: LibraryService) {}

  @Post('library/files')
  @RequirePermissions('library:write')
  @UseInterceptors(FileInterceptor('file', { dest: libraryTmpDir(), limits: { fileSize: env.maxLibraryUploadBytes, files: 1 } }))
  uploadFile(@CurrentUser() user: AuthUser, @UploadedFile() file: DiskUpload | undefined) {
    return this.service.uploadFile(user, file);
  }

  @Post('library/resources')
  @RequirePermissions('library:write')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateLibraryResourceDto) {
    return this.service.create(user, dto);
  }

  @Get('library/resources')
  @RequirePermissions('library:read')
  list(@CurrentUser() user: AuthUser, @Query() query: LibraryQueryDto) {
    return this.service.list(user, query);
  }

  @Get('library/resources/:id')
  @RequirePermissions('library:read')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(user, id);
  }

  @Patch('library/resources/:id')
  @RequirePermissions('library:write')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLibraryResourceDto) {
    return this.service.update(user, id, dto);
  }

  @Delete('library/resources/:id')
  @HttpCode(204)
  @RequirePermissions('library:write')
  archive(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.archive(user, id);
  }

  @Post('library/resources/:id/link')
  @HttpCode(200)
  @RequirePermissions('library:read')
  link(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.link(user, id);
  }

  /** Lectura del PDF con enlace firmado; admite rangos para que el visor cargue por partes. */
  @Public()
  @Get('library/files/:token')
  async read(@Param('token') token: string, @Headers('range') range: string | undefined, @Res() res: Response) {
    const file = await this.service.openLink(token);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (range) {
      const part = parseRange(range, file.size);
      if (!part) {
        res.setHeader('Content-Range', `bytes */${file.size}`);
        throw new AppException(416, 'RANGE_NOT_SATISFIABLE', 'El rango pedido no existe en el archivo.');
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${part.start}-${part.end}/${file.size}`);
      res.setHeader('Content-Length', String(part.end - part.start + 1));
      createReadStream(file.path, part).pipe(res);
      return;
    }
    res.setHeader('Content-Length', String(file.size));
    createReadStream(file.path).pipe(res);
  }
}
