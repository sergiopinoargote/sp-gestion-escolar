import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CoursesService } from './courses.service';
import {
  CreateCourseDto,
  CreateGradeLevelDto,
  CreateSubjectDto,
  EnrollStudentsDto,
  GenerateGradeLevelsDto,
  ListCoursesQueryDto,
  SetCourseSubjectsDto,
  UpdateSubjectDto,
} from './dto/academic.dto';
import { GradeLevelsService } from './grade-levels.service';
import { SubjectsService } from './subjects.service';

@Controller()
export class AcademicController {
  constructor(
    private readonly gradeLevels: GradeLevelsService,
    private readonly subjects: SubjectsService,
    private readonly courses: CoursesService,
  ) {}

  // ----- Grados
  @Get('grade-levels')
  @RequirePermissions('academic:read')
  listGradeLevels(@CurrentUser() user: AuthUser) {
    return this.gradeLevels.list(user.institutionId);
  }

  @Post('grade-levels')
  @RequirePermissions('academic:manage')
  createGradeLevel(@CurrentUser() user: AuthUser, @Body() dto: CreateGradeLevelDto) {
    return this.gradeLevels.create(user.institutionId, dto);
  }

  @Post('grade-levels/generate')
  @HttpCode(200)
  @RequirePermissions('academic:manage')
  generateGradeLevels(@CurrentUser() user: AuthUser, @Body() dto: GenerateGradeLevelsDto) {
    return this.gradeLevels.generate(user.institutionId, dto.levelCodes);
  }

  // ----- Materias
  @Get('subjects')
  @RequirePermissions('academic:read')
  listSubjects(@CurrentUser() user: AuthUser) {
    return this.subjects.list(user.institutionId);
  }

  @Post('subjects')
  @RequirePermissions('academic:manage')
  createSubject(@CurrentUser() user: AuthUser, @Body() dto: CreateSubjectDto) {
    return this.subjects.create(user.institutionId, dto);
  }

  @Patch('subjects/:id')
  @RequirePermissions('academic:manage')
  updateSubject(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSubjectDto) {
    return this.subjects.update(user.institutionId, id, dto);
  }

  // ----- Cursos
  @Get('courses')
  @RequirePermissions('academic:read')
  listCourses(@CurrentUser() user: AuthUser, @Query() query: ListCoursesQueryDto) {
    return this.courses.list(user.institutionId, query.academicYearId);
  }

  @Post('courses')
  @RequirePermissions('academic:manage')
  createCourse(@CurrentUser() user: AuthUser, @Body() dto: CreateCourseDto) {
    return this.courses.create(user.institutionId, dto);
  }

  @Get('courses/:courseId')
  @RequirePermissions('academic:read')
  getCourse(@CurrentUser() user: AuthUser, @Param('courseId', ParseUUIDPipe) courseId: string) {
    return this.courses.get(user.institutionId, courseId);
  }

  @Put('courses/:courseId/subjects')
  @RequirePermissions('academic:manage')
  setCourseSubjects(
    @CurrentUser() user: AuthUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: SetCourseSubjectsDto,
  ) {
    return this.courses.setSubjects(user.institutionId, courseId, dto.items);
  }

  @Post('courses/:courseId/enrollments')
  @HttpCode(200)
  @RequirePermissions('academic:manage')
  enroll(
    @CurrentUser() user: AuthUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: EnrollStudentsDto,
  ) {
    return this.courses.enroll(user.institutionId, courseId, dto.studentIds);
  }

  @Get('courses/:courseId/students')
  @RequirePermissions('academic:read')
  courseStudents(@CurrentUser() user: AuthUser, @Param('courseId', ParseUUIDPipe) courseId: string) {
    return this.courses.students(user, courseId);
  }
}
