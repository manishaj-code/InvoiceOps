import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { PaginationQueryDto } from '../common/http/pagination';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok, paginated } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import {
  CreateVendorDto,
  ListVendorsDto,
  MergeVendorDto,
  SuggestVendorDto,
  UpdateVendorDto,
} from './dto/vendor.dto';
import { VendorHistoryService } from './vendor-history.service';
import { VendorMergeService } from './vendor-merge.service';
import { VendorService } from './vendor.service';

const page = (query: PaginationQueryDto, total: number) => ({
  page: query.page,
  pageSize: query.pageSize,
  total,
});

@ApiTags('vendors')
@ApiBearerAuth()
@Controller('vendors')
export class VendorsController {
  constructor(
    private readonly vendors: VendorService,
    private readonly history: VendorHistoryService,
    private readonly merges: VendorMergeService,
  ) {}

  @Get()
  @Roles(CAPABILITIES['vendor.view'])
  @ApiOperation({ summary: 'List vendors' })
  async list(@CurrentUser() user: AuthUser, @Query() query: ListVendorsDto) {
    const result = await this.vendors.list(user.organizationId, query);
    return paginated(result.items, page(query, result.total));
  }

  // Declared before `:id`, which would otherwise capture the word.
  @Get('suggest')
  @Roles(CAPABILITIES['vendor.view'])
  @ApiOperation({ summary: 'Vendors a document may be naming' })
  async suggest(
    @CurrentUser() user: AuthUser,
    @Query() query: SuggestVendorDto,
  ) {
    return ok(await this.vendors.suggest(user.organizationId, query));
  }

  @Get(':id')
  @Roles(CAPABILITIES['vendor.view'])
  @ApiOperation({ summary: 'One vendor with totals per currency' })
  async detail(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return ok(await this.history.detail(user.organizationId, id));
  }

  @Get(':id/invoices')
  @Roles(CAPABILITIES['vendor.view'])
  @ApiOperation({ summary: 'Invoices of one vendor' })
  async invoices(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.history.invoices(user.organizationId, id, query);
    return paginated(result.items, page(query, result.total));
  }

  @Get(':id/payments')
  @Roles(CAPABILITIES['payment.view'])
  @ApiOperation({ summary: 'Payments to one vendor' })
  async payments(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    const result = await this.history.payments(user.organizationId, id, query);
    return paginated(result.items, page(query, result.total));
  }

  @Post()
  @Roles(CAPABILITIES['vendor.write'])
  @ApiOperation({ summary: 'Create a vendor' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateVendorDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.vendors.create(user, body, context));
  }

  @Patch(':id')
  @Roles(CAPABILITIES['vendor.write'])
  @ApiOperation({ summary: 'Edit a vendor' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateVendorDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.vendors.update(user, id, body, context));
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @Roles(CAPABILITIES['vendor.admin'])
  @ApiOperation({ summary: 'Deactivate a vendor' })
  async deactivate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.vendors.deactivate(user, id, context));
  }

  @Post(':id/merge')
  @HttpCode(200)
  @Roles(CAPABILITIES['vendor.admin'])
  @ApiOperation({ summary: 'Merge this vendor into another' })
  async merge(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: MergeVendorDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.merges.merge(user, id, body.intoId, context));
  }
}
