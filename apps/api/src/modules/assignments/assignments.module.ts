import { Module } from '@nestjs/common';
import { GradebookModule } from '../gradebook/gradebook.module';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
import { StudentAssignmentsService } from './student-assignments.service';
import { SubmissionsService } from './submissions.service';

@Module({
  imports: [GradebookModule],
  controllers: [AssignmentsController],
  providers: [AssignmentsService, SubmissionsService, StudentAssignmentsService],
})
export class AssignmentsModule {}
