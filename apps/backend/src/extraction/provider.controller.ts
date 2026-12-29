// Tells the web app whether extraction is live or the demo adapter.
import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ok } from '../common/http/response';
import { ProviderStatusService } from './provider-status.service';

@ApiTags('extraction')
@ApiBearerAuth()
@Controller('extraction')
export class ProviderController {
  constructor(private readonly status: ProviderStatusService) {}

  @Get('provider')
  @ApiOperation({ summary: 'AI provider mode: LIVE, DEMO or UNKNOWN' })
  async provider() {
    return ok({ mode: await this.status.mode() });
  }
}
