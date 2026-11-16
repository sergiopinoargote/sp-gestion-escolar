import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CreateUserDto, ListUsersQueryDto, SetGuardiansDto, UpdateUserDto } from './dto/user.dto';
import { UsersService } from './users.service';

@Controller()
@RequirePermissions('users:manage')
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Post('users')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateUserDto) {
    return this.service.create(user.institutionId, dto);
  }

  @Get('users')
  list(@CurrentUser() user: AuthUser, @Query() query: ListUsersQueryDto) {
    return this.service.list(user.institutionId, query);
  }

  @Get('users/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(user.institutionId, id);
  }

  @Patch('users/:id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.service.update(user.institutionId, id, dto);
  }

  @Delete('users/:id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(user.institutionId, id, user.id);
  }

  @Put('students/:studentId/guardians')
  setGuardians(
    @CurrentUser() user: AuthUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: SetGuardiansDto,
  ) {
    return this.service.setGuardians(user.institutionId, studentId, dto.guardians);
  }
}
