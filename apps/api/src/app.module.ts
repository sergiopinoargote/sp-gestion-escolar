import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { env } from './config/env';
import { CacheModule } from './infrastructure/cache/cache.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { AccessModule } from './modules/access/access.module';
import { AcademicModule } from './modules/academic/academic.module';
import { AcademicYearsModule } from './modules/academic-years/academic-years.module';
import { AssignmentsModule } from './modules/assignments/assignments.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { AuthModule } from './modules/auth/auth.module';
import { CountryConfigModule } from './modules/country-config/country-config.module';
import { FilesModule } from './modules/files/files.module';
import { GradebookModule } from './modules/gradebook/gradebook.module';
import { LibraryModule } from './modules/library/library.module';
import { PlatformModule } from './modules/platform/platform.module';
import { HealthController } from './modules/health/health.controller';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    JwtModule.register({
      global: true,
      secret: env.jwtAccessSecret,
      signOptions: { expiresIn: env.accessTokenTtlSeconds },
    }),
    PrismaModule,
    CacheModule,
    AccessModule,
    AuthModule,
    CountryConfigModule,
    AcademicYearsModule,
    UsersModule,
    AcademicModule,
    FilesModule,
    AttendanceModule,
    AssignmentsModule,
    GradebookModule,
    PlatformModule,
    LibraryModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // El orden importa: primero se autentica, después se comprueban permisos.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
