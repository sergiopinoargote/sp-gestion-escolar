import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { cookieOptions, REFRESH_COOKIE } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { CreateInstitutionDto } from './dto/platform.dto';
import { PlatformService } from './platform.service';

@Controller('platform')
@RequirePermissions('platform:manage')
export class PlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('institutions')
  list() {
    return this.platform.list();
  }

  @Post('institutions')
  create(@Body() dto: CreateInstitutionDto) {
    return this.platform.create(dto);
  }

  /** Entra a gestionar una institución: nueva sesión con esa institución activa. */
  @Post('institutions/:id/enter')
  @HttpCode(200)
  async enter(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.switchTo(user, id, req, res);
  }

  /** Vuelve al panel de la plataforma. */
  @Post('leave')
  @HttpCode(200)
  async leave(@CurrentUser() user: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const home = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { institutionId: true } });
    return this.switchTo(user, home.institutionId, req, res);
  }

  private async switchTo(user: AuthUser, institutionId: string, req: Request, res: Response) {
    const home = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { institutionId: true } });
    await this.platform.assertManageable(institutionId, home.institutionId);
    // La sesión anterior se cierra para que no queden dos activas en el mismo navegador.
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE]);
    const { refreshToken, ...session } = await this.auth.switchInstitution(user.id, institutionId, req.headers['user-agent']);
    res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions);
    return session;
  }
}
