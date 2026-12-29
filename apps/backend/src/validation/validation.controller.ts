import {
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
import { ValidationService } from './validation.service';

@ApiTags('validation')
@ApiBearerAuth()
@Controller('invoices')
export class ValidationController {
  constructor(private readonly validation: ValidationService) {}

  @Get(':id/validation')
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: 'Latest validation results and earlier runs' })
  async get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return ok(await this.validation.get(user.organizationId, id));
  }

  @Post(':id/validate')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.correct'])
  @ApiOperation({ summary: 'Run the validation rules again' })
  async validate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(
      await this.validation.revalidate(user.organizationId, id, {
        actorId: user.userId,
        correlationId: context.requestId,
        ip: context.ip,
      }),
    );
  }
}
