import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { WorklistService } from './worklist.service';

@ApiTags('worklist')
@ApiBearerAuth()
@Controller('worklist')
export class WorklistController {
  constructor(private readonly worklist: WorklistService) {}

  // The content is narrowed by the caller's other capabilities.
  @Get()
  @Roles(CAPABILITIES['dashboard.view'])
  @ApiOperation({
    summary: "Today's work in order, with a next step each. Saves nothing",
  })
  async list(@CurrentUser() user: AuthUser) {
    return ok(await this.worklist.list(user));
  }
}
