import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ConductService } from './conduct.service';
import {
  BulkGradesDto,
  ConductDto,
  CreateGradeItemDto,
  GradebookQueryDto,
  OverrideDto,
  ReportQueryDto,
  SupplementaryDto,
  UpdateGradeItemDto,
} from './dto/gradebook.dto';
import { GradeItemsService } from './grade-items.service';
import { PeriodsService } from './periods.service';
import { ReportService } from './report.service';

@Controller()
export class GradebookController {
  constructor(
    private readonly items: GradeItemsService,
    private readonly periods: PeriodsService,
    private readonly conduct: ConductService,
    private readonly report: ReportService,
  ) {}

  @Get('course-subjects/:id/gradebook')
  @RequirePermissions('grades:read')
  view(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() query: GradebookQueryDto) {
    return this.items.view(user, id, query.periodId);
  }

  @Post('course-subjects/:id/grade-items')
  @RequirePermissions('grades:write')
  createItem(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateGradeItemDto) {
    return this.items.create(user, id, dto);
  }

  @Patch('grade-items/:id')
  @RequirePermissions('grades:write')
  updateItem(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGradeItemDto) {
    return this.items.update(user, id, dto);
  }

  @Delete('grade-items/:id')
  @HttpCode(204)
  @RequirePermissions('grades:write')
  removeItem(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.items.remove(user, id);
  }

  @Put('grade-items/:id/grades')
  @RequirePermissions('grades:write')
  saveGrades(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BulkGradesDto) {
    return this.items.saveGrades(user, id, dto);
  }

  @Patch('period-grades/:id/override')
  @RequirePermissions('grades:write')
  override(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OverrideDto) {
    return this.items.override(user, id, dto);
  }

  @Post('academic-periods/:id/close')
  @HttpCode(200)
  @RequirePermissions('academic:manage')
  closePeriod(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.periods.close(user, id);
  }

  @Get('course-subjects/:id/final-grades')
  @RequirePermissions('grades:read')
  finals(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.items.finals(user, id);
  }

  @Put('final-grades/:id/supplementary')
  @RequirePermissions('grades:write')
  supplementary(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SupplementaryDto) {
    return this.items.setSupplementary(user, id, dto.score);
  }

  @Get('courses/:courseId/conduct-grades')
  @RequirePermissions('academic:read')
  listConduct(
    @CurrentUser() user: AuthUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Query() query: GradebookQueryDto,
  ) {
    return this.conduct.list(user, courseId, query.periodId);
  }

  @Put('courses/:courseId/conduct-grades')
  @RequirePermissions('conduct:write')
  saveConduct(@CurrentUser() user: AuthUser, @Param('courseId', ParseUUIDPipe) courseId: string, @Body() dto: ConductDto) {
    return this.conduct.save(user, courseId, dto);
  }

  @Get('students/:studentId/report')
  @RequirePermissions('grades:read')
  studentReport(
    @CurrentUser() user: AuthUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query() query: ReportQueryDto,
  ) {
    return this.report.forStudent(user, studentId, query.academicYearId);
  }
}
