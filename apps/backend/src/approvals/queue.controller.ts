import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { ok, paginated } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { ApprovalQueueDto } from './dto/approval.dto';
import { QueueService } from './queue.service';

@ApiTags('approvals')
@ApiBearerAuth()
@Controller('approvals')
export class QueueController {
  constructor(private readonly queues: QueueService) {}

  // Every role works one of the queues; the service checks which.
  @Get()
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: 'Invoices waiting for approval or for review' })
  async list(@CurrentUser() user: AuthUser, @Query() query: ApprovalQueueDto) {
    const { items, total } = await this.queues.list(user, query);
    return paginated(items, {
      page: query.page,
      pageSize: query.pageSize,
      total,
    });
  }

  @Get('count')
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: "Items waiting for the signed-in user's action" })
  async count(@CurrentUser() user: AuthUser) {
    return ok(await this.queues.count(user));
  }
}
