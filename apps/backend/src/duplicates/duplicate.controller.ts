import {
  Body,
  Controller,
  Get,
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
import { DecideDuplicateDto } from './dto/decide-duplicate.dto';
import { DuplicateService } from './duplicate.service';

@ApiTags('duplicates')
@ApiBearerAuth()
@Controller()
export class DuplicateController {
  constructor(private readonly duplicates: DuplicateService) {}

  @Get('invoices/:id/duplicates')
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: 'Possible duplicates with reasons and decisions' })
  async list(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return ok(await this.duplicates.list(user.organizationId, id));
  }

  @Post('duplicates/:id/decision')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.correct'])
  @ApiOperation({ summary: 'Confirm or dismiss a possible duplicate' })
  async decide(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DecideDuplicateDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(
      await this.duplicates.decide(user.organizationId, id, body.decision, {
        actorId: user.userId,
        correlationId: context.requestId,
        ip: context.ip,
      }),
    );
  }
}
