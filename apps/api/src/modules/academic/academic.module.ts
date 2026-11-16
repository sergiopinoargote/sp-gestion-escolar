import { Module } from '@nestjs/common';
import { CountryConfigModule } from '../country-config/country-config.module';
import { AcademicController } from './academic.controller';
import { CoursesService } from './courses.service';
import { GradeLevelsService } from './grade-levels.service';
import { SubjectsService } from './subjects.service';

@Module({
  imports: [CountryConfigModule],
  controllers: [AcademicController],
  providers: [GradeLevelsService, SubjectsService, CoursesService],
})
export class AcademicModule {}
