import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { IdempotencyKey } from '../common/http/idempotency-key';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { DecisionService } from './decision.service';
import { ApproveDto, CommentedDecisionDto } from './dto/approval.dto';

@ApiTags('approvals')
@ApiBearerAuth()
@Controller('invoices')
export class DecisionController {
  constructor(private readonly decisions: DecisionService) {}

  @Post(':id/approve')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.approve'])
  @ApiOperation({ summary: 'Approve a submitted invoice' })
  async approve(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveDto,
    @IdempotencyKey() idempotencyKey: string | undefined,
    @ReqContext() context: RequestContext,
  ) {
    const request = { ...dto, idempotencyKey };
    return ok(
      await this.decisions.decide(user, id, 'APPROVED', request, context),
    );
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.approve'])
  @ApiOperation({ summary: 'Reject a submitted invoice, with a comment' })
  async reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CommentedDecisionDto,
    @IdempotencyKey() idempotencyKey: string | undefined,
    @ReqContext() context: RequestContext,
  ) {
    const request = { ...dto, idempotencyKey };
    return ok(
      await this.decisions.decide(user, id, 'REJECTED', request, context),
    );
  }

  @Post(':id/reopen')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.reopen'])
  @ApiOperation({ summary: 'Return an approved, unpaid invoice to review' })
  async reopen(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CommentedDecisionDto,
    @IdempotencyKey() idempotencyKey: string | undefined,
    @ReqContext() context: RequestContext,
  ) {
    const request = { ...dto, idempotencyKey };
    return ok(
      await this.decisions.decide(user, id, 'REOPENED', request, context),
    );
  }
}
