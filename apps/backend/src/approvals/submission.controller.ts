import {
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { SubmissionService } from './submission.service';

@ApiTags('approvals')
@ApiBearerAuth()
@Controller('invoices')
export class SubmissionController {
  constructor(private readonly submissions: SubmissionService) {}

  @Post(':id/submit')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.submit'])
  @ApiOperation({ summary: 'Submit a reviewed invoice for approval' })
  async submit(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.submissions.submit(user, id, context));
  }
}
