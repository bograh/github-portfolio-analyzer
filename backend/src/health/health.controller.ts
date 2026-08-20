import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { HealthService, type HealthResult } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  live(): Promise<HealthResult> {
    return this.healthService.live();
  }

  @Get('ready')
  async ready(): Promise<HealthResult> {
    const result = await this.healthService.ready();
    if (result.status === 'error') {
      throw new ServiceUnavailableException(result);
    }
    return result;
  }
}
