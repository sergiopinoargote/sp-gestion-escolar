import { Module } from '@nestjs/common';
import { CountryConfigModule } from '../country-config/country-config.module';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';
import { JustificationsService } from './justifications.service';

@Module({
  imports: [CountryConfigModule],
  controllers: [AttendanceController],
  providers: [AttendanceService, JustificationsService],
})
export class AttendanceModule {}
