import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { AssignmentsService } from './assignments.service';
import {
  CreateAssignmentDto,
  GradeSubmissionDto,
  ReturnSubmissionDto,
  SaveSubmissionDto,
  StudentAssignmentsQueryDto,
  UpdateAssignmentDto,
} from './dto/assignment.dto';
import { StudentAssignmentsService } from './student-assignments.service';
import { SubmissionsService } from './submissions.service';

@Controller()
export class AssignmentsController {
  constructor(
    private readonly assignments: AssignmentsService,
    private readonly submissions: SubmissionsService,
    private readonly studentAssignments: StudentAssignmentsService,
  ) {}

  // ----- Docente
  @Post('course-subjects/:id/assignments')
  @RequirePermissions('assignments:write')
  create(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateAssignmentDto) {
    return this.assignments.create(user, id, dto);
  }

  @Get('course-subjects/:id/assignments')
  @RequirePermissions('assignments:write')
  listForCourseSubject(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.assignments.listForCourseSubject(user, id);
  }

  @Patch('assignments/:id')
  @RequirePermissions('assignments:write')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAssignmentDto) {
    return this.assignments.update(user, id, dto);
  }

  @Delete('assignments/:id')
  @HttpCode(204)
  @RequirePermissions('assignments:write')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.assignments.remove(user, id);
  }

  @Post('assignments/:id/publish')
  @HttpCode(200)
  @RequirePermissions('assignments:write')
  publish(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.assignments.publish(user, id);
  }

  @Get('assignments/:id/submissions')
  @RequirePermissions('assignments:write')
  listSubmissions(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.submissions.listForAssignment(user, id);
  }

  @Patch('submissions/:id/grade')
  @RequirePermissions('grades:write')
  grade(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GradeSubmissionDto) {
    return this.submissions.grade(user, id, dto);
  }

  @Patch('submissions/:id/return')
  @RequirePermissions('assignments:write')
  returnForRevision(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReturnSubmissionDto,
  ) {
    return this.submissions.returnForRevision(user, id, dto.feedback);
  }

  // ----- Estudiante, representante y consulta
  @Get('assignments/:id')
  @RequirePermissions('assignments:read')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.assignments.detail(user, id);
  }

  @Put('assignments/:id/submission')
  @RequirePermissions('submissions:write')
  saveSubmission(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveSubmissionDto) {
    return this.submissions.save(user, id, dto);
  }

  @Get('students/:studentId/assignments')
  @RequirePermissions('assignments:read')
  listForStudent(
    @CurrentUser() user: AuthUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query() query: StudentAssignmentsQueryDto,
  ) {
    return this.studentAssignments.list(user, studentId, query.status);
  }
}
