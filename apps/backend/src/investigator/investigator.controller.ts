import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import {
  IDEMPOTENCY_HEADER,
  IdempotencyKey,
} from '../common/http/idempotency-key';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { ConfirmExplanationDto, InvestigateDto } from './dto/investigator.dto';
import { InvestigatorService } from './investigator.service';

@ApiTags('reconciliation')
@ApiBearerAuth()
@Controller('reconciliation')
export class InvestigatorController {
  constructor(private readonly investigator: InvestigatorService) {}

  @Post(':id/investigate')
  @HttpCode(200)
  @Roles(CAPABILITIES['recon.manage'])
  @ApiOperation({
    summary: 'Explain the unmatched money-out rows. Saves nothing',
  })
  async investigate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: InvestigateDto,
  ) {
    return ok(
      await this.investigator.investigate(
        user.organizationId,
        id,
        body.transactionId,
      ),
    );
  }

  @Post('transactions/:id/explanation/confirm')
  @HttpCode(200)
  @Roles(CAPABILITIES['payment.write'])
  @ApiHeader({ name: IDEMPOTENCY_HEADER, required: false })
  @ApiOperation({
    summary: 'Confirm an investigated answer in one transaction',
  })
  async confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ConfirmExplanationDto,
    @IdempotencyKey() key: string | undefined,
    @ReqContext() context: RequestContext,
  ) {
    return ok(
      await this.investigator.confirm(user, id, body.proposalId, key, context),
    );
  }
}
