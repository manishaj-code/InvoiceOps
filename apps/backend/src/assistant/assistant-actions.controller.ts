import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { AppException } from '../common/exceptions/app.exception';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { AssistantActionsService } from './actions/assistant-actions.service';
import { ConfirmActionDto, ProposeActionDto } from './dto/action.dto';
import { ReconActionsService } from './recon/recon-actions.service';
import { isReconAction } from './recon/recon.types';

function required(invoiceId: string | undefined): string {
  if (!invoiceId) {
    throw new AppException('VALIDATION_FAILED', 'Name the invoice');
  }
  return invoiceId;
}

/**
 * Actions that change records, each in two steps. The route needs the assistant itself; the
 * service then checks the capability of the action (submit, approve, matching or payment).
 */
@ApiTags('assistant')
@ApiBearerAuth()
@Controller('assistant/actions')
export class AssistantActionsController {
  constructor(
    private readonly actions: AssistantActionsService,
    private readonly recon: ReconActionsService,
  ) {}

  @Post('propose')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.upload'])
  @ApiOperation({
    summary:
      'Show what an action would do and sign a confirmation token. Changes nothing',
  })
  async propose(@CurrentUser() user: AuthUser, @Body() body: ProposeActionDto) {
    const { action, invoiceId, statementId, ...rest } = body;
    return ok(
      isReconAction(action)
        ? await this.recon.propose(user, action, {
            statementId: statementId!,
            invoiceId,
            ...rest,
          })
        : // Submit and approve take one invoice; the DTO only waives it for a split.
          await this.actions.propose(user, action, required(invoiceId)),
    );
  }

  @Post('confirm')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.upload'])
  @ApiOperation({
    summary:
      'Carry out a confirmed action. Safe to repeat; refused when the record changed',
  })
  async confirm(
    @CurrentUser() user: AuthUser,
    @Body() body: ConfirmActionDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(
      await this.actions.confirm(user, body.token, context, body.reason),
    );
  }
}
