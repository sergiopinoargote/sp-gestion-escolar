import { Module } from '@nestjs/common';
import { CountryConfigModule } from '../country-config/country-config.module';
import { ConductService } from './conduct.service';
import { GradeItemsService } from './grade-items.service';
import { GradebookController } from './gradebook.controller';
import { GradebookService } from './gradebook.service';
import { PeriodsService } from './periods.service';
import { ReportService } from './report.service';

@Module({
  imports: [CountryConfigModule],
  controllers: [GradebookController],
  providers: [GradebookService, GradeItemsService, PeriodsService, ConductService, ReportService],
  exports: [GradebookService],
})
export class GradebookModule {}
