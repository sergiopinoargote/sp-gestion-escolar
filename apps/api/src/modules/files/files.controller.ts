import { Controller, Get, Header, Param, ParseUUIDPipe, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { env } from '../../config/env';
import { FilesService, type UploadedFilePayload } from './files.service';

@Controller('files')
export class FilesController {
  constructor(private readonly service: FilesService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: env.maxUploadBytes, files: 1 } }))
  upload(@CurrentUser() user: AuthUser, @UploadedFile() file: UploadedFilePayload | undefined) {
    return this.service.upload(user, file);
  }

  @Get(':id/download')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  download(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.download(user, id);
  }
}
