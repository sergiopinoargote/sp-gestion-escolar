import { Controller, Get } from '@nestjs/common';
import { CountryConfigService } from './country-config.service';

@Controller('country-configs')
export class CountryConfigController {
  constructor(private readonly service: CountryConfigService) {}

  @Get()
  list() {
    return this.service.list();
  }
}
