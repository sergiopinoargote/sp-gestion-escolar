import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { AcademicYearsService } from './academic-years.service';
import { CreateAcademicYearDto } from './dto/create-academic-year.dto';

@Controller('academic-years')
export class AcademicYearsController {
  constructor(private readonly service: AcademicYearsService) {}

  @Post()
  @RequirePermissions('academic:manage')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAcademicYearDto) {
    return this.service.create(user.institutionId, dto);
  }

  @Get()
  @RequirePermissions('academic:read')
  list(@CurrentUser() user: AuthUser) {
    return this.service.list(user.institutionId);
  }

  @Get(':id')
  @RequirePermissions('academic:read')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(user.institutionId, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('academic:manage')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(user.institutionId, id);
  }
}
