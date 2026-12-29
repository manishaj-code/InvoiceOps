import {
  Body,
  Controller,
  Get,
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
import { AdjustmentDto } from './dto/payment.dto';
import { InvoicePaymentsService } from './invoice-payments.service';

@ApiTags('payments')
@ApiBearerAuth()
@Controller('invoices')
export class InvoicePaymentsController {
  constructor(private readonly service: InvoicePaymentsService) {}

  @Get(':id/payments')
  @Roles(CAPABILITIES['payment.view'])
  @ApiOperation({ summary: 'Allocations, adjustments and outstanding amount' })
  async summary(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return ok(await this.service.summary(user.organizationId, id));
  }

  @Post(':id/adjustments')
  @Roles(CAPABILITIES['adjustment.write'])
  @ApiOperation({ summary: 'Record a credit note or write-off' })
  async adjust(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AdjustmentDto,
    @ReqContext() context: RequestContext,
  ) {
    await this.service.adjust(user, id, body, context);
    return ok(await this.service.summary(user.organizationId, id));
  }
}
