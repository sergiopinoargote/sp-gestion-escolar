import { Module } from '@nestjs/common';
import { CountryConfigController } from './country-config.controller';
import { CountryConfigService } from './country-config.service';

@Module({
  controllers: [CountryConfigController],
  providers: [CountryConfigService],
  exports: [CountryConfigService],
})
export class CountryConfigModule {}
