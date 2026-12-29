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
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { LinkVendorDto } from './dto/vendor.dto';
import { InvoiceVendorService } from './invoice-vendor.service';

@ApiTags('invoices')
@ApiBearerAuth()
@Controller('invoices')
export class InvoiceVendorController {
  constructor(private readonly service: InvoiceVendorService) {}

  @Post(':id/vendor/create')
  @HttpCode(200)
  @Roles(CAPABILITIES['vendor.write'])
  @ApiOperation({
    summary: 'Create a vendor from the invoice and link the invoice to it',
  })
  async createFromInvoice(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.service.createFromInvoice(user, id, context));
  }

  @Post(':id/vendor')
  @HttpCode(200)
  @Roles(CAPABILITIES['vendor.write'])
  @ApiOperation({ summary: 'Link an invoice to a vendor' })
  async link(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: LinkVendorDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.service.link(user, id, body.vendorId, context));
  }
}
