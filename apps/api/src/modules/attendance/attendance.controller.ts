import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { AttendanceService } from './attendance.service';
import {
  BulkAttendanceDto,
  CreateJustificationDto,
  DateRangeQueryDto,
  ListJustificationsQueryDto,
  ReviewJustificationDto,
  SheetQueryDto,
  SignLessonDto,
} from './dto/attendance.dto';
import { JustificationsService } from './justifications.service';

@Controller()
export class AttendanceController {
  constructor(
    private readonly attendance: AttendanceService,
    private readonly justifications: JustificationsService,
  ) {}

  @Post('course-subjects/:id/lesson-sessions')
  @RequirePermissions('attendance:write')
  signLesson(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SignLessonDto) {
    return this.attendance.signLesson(user, id, dto);
  }

  @Put('attendance/bulk')
  @RequirePermissions('attendance:write')
  saveBulk(@CurrentUser() user: AuthUser, @Body() dto: BulkAttendanceDto) {
    return this.attendance.saveBulk(user, dto);
  }

  @Get('courses/:courseId/attendance')
  @RequirePermissions('attendance:read')
  sheet(
    @CurrentUser() user: AuthUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Query() query: SheetQueryDto,
  ) {
    return this.attendance.sheet(user, courseId, query.date, query.lessonSessionId);
  }

  @Get('students/:studentId/attendance')
  @RequirePermissions('attendance:read')
  studentAttendance(
    @CurrentUser() user: AuthUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query() query: DateRangeQueryDto,
  ) {
    return this.attendance.studentAttendance(user, studentId, query.from, query.to);
  }

  @Post('students/:studentId/justifications')
  @RequirePermissions('justifications:submit')
  createJustification(
    @CurrentUser() user: AuthUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateJustificationDto,
  ) {
    return this.justifications.create(user, studentId, dto);
  }

  @Get('students/:studentId/justifications')
  @RequirePermissions('attendance:read')
  studentJustifications(@CurrentUser() user: AuthUser, @Param('studentId', ParseUUIDPipe) studentId: string) {
    return this.justifications.listForStudent(user, studentId);
  }

  @Get('justifications')
  @RequirePermissions('justifications:review')
  reviewQueue(@CurrentUser() user: AuthUser, @Query() query: ListJustificationsQueryDto) {
    return this.justifications.listForReview(user, query);
  }

  @Patch('justifications/:id/review')
  @RequirePermissions('justifications:review')
  review(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewJustificationDto) {
    return this.justifications.review(user, id, dto);
  }
}
