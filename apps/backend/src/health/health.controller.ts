import { Controller, Get, HttpStatus, Logger, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../common/auth/decorators';
import { ok, SuccessBody } from '../common/http/response';
import { HealthService, HealthReport } from './health.service';

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly health: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Liveness and database reachability' })
  async check(
    @Res({ passthrough: true }) res: Response,
  ): Promise<SuccessBody<HealthReport>> {
    const report = await this.health.check();
    if (report.db !== 'ok') {
      this.logger.warn('Health check: database unreachable');
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return ok(report);
  }
}
