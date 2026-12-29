import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { ReqContext } from '../../common/http/request-context';
import type { RequestContext } from '../../common/http/request-context';
import { ok } from '../../common/http/response';
import { AppException } from '../../common/exceptions/app.exception';
import { CAPABILITIES } from '../../common/permissions';
import { EmailIntakeAllowedGuard } from '../intake-flag';
import { MailboxCheckService } from '../intake/mailbox-check.service';
import {
  SaveEmailSettingsDto,
  SetIntakeEnabledDto,
} from './email-settings.dto';
import { EmailSettingsService } from './email-settings.service';
import { MailboxConnectionService } from './mailbox-connection.service';

/** Routes that open a connection to a server the user named. */
const CONNECT_RATE_LIMIT = { ttl: 60_000, limit: 10 };

@ApiTags('email intake')
@UseGuards(EmailIntakeAllowedGuard)
@ApiBearerAuth()
@Roles(CAPABILITIES['email.manage'])
@Controller('organization/email-intake')
export class EmailSettingsController {
  constructor(
    private readonly settings: EmailSettingsService,
    private readonly connection: MailboxConnectionService,
    private readonly checks: MailboxCheckService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Mailbox settings and intake status' })
  async get(@CurrentUser() user: AuthUser) {
    return ok(await this.settings.get(user.organizationId));
  }

  @Put()
  @ApiOperation({ summary: 'Save the mailbox settings' })
  async save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveEmailSettingsDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.settings.save(user, dto, context));
  }

  @Delete()
  @ApiOperation({ summary: 'Disconnect the mailbox and remove its password' })
  async disconnect(
    @CurrentUser() user: AuthUser,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.settings.disconnect(user, context));
  }

  @Post('test')
  @HttpCode(200)
  @Throttle({ default: CONNECT_RATE_LIMIT })
  @ApiOperation({ summary: 'Test the saved connection' })
  async test(
    @CurrentUser() user: AuthUser,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.connection.test(user, context));
  }

  @Post('check')
  @HttpCode(200)
  @Throttle({ default: CONNECT_RATE_LIMIT })
  @ApiOperation({ summary: 'Check the mailbox now' })
  async check(
    @CurrentUser() user: AuthUser,
    @ReqContext() context: RequestContext,
  ) {
    await this.connection.requestCheck(user, context);
    const result = await this.checks.check(user.organizationId, context);
    if (!result) {
      throw new AppException('CONFLICT', 'A check is already running');
    }
    const settings = await this.settings.get(user.organizationId);
    return ok({ ...settings, result });
  }

  @Post('enabled')
  @HttpCode(200)
  @Throttle({ default: CONNECT_RATE_LIMIT })
  @ApiOperation({ summary: 'Turn email intake on or off' })
  async setEnabled(
    @CurrentUser() user: AuthUser,
    @Body() dto: SetIntakeEnabledDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.connection.setEnabled(user, dto.enabled, context));
  }
}
