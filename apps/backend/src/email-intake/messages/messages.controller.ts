import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { ReqContext } from '../../common/http/request-context';
import type { RequestContext } from '../../common/http/request-context';
import { ok, paginated } from '../../common/http/response';
import { CAPABILITIES } from '../../common/permissions';
import { EmailIntakeAllowedGuard } from '../intake-flag';
import { ListEmailMessagesDto } from './messages.dto';
import { EmailMessagesService } from './messages.service';

@ApiTags('email intake')
@UseGuards(EmailIntakeAllowedGuard)
@ApiBearerAuth()
@Roles(CAPABILITIES['invoice.upload'])
@Controller('email-intake/messages')
export class EmailMessagesController {
  constructor(private readonly messages: EmailMessagesService) {}

  @Get()
  @ApiOperation({ summary: 'Emails seen by intake, newest first' })
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListEmailMessagesDto,
  ) {
    const { items, total } = await this.messages.list(
      user.organizationId,
      query,
    );
    const { page, pageSize } = query;
    return paginated(items, { page, pageSize, total });
  }

  @Post(':id/release')
  @HttpCode(200)
  @ApiOperation({ summary: 'Import a held email' })
  async release(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.messages.release(user, id, context));
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject a held or failed email' })
  async reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.messages.reject(user, id, context));
  }

  @Post(':id/retry')
  @HttpCode(200)
  @ApiOperation({ summary: 'Try a failed email again' })
  async retry(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.messages.retry(user, id, context));
  }
}
