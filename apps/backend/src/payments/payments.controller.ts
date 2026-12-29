import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
import { ok, paginated } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { AllocationService } from './allocation.service';
import {
  AllocateDto,
  CreatePaymentDto,
  ListPaymentsDto,
  ReasonDto,
} from './dto/payment.dto';
import { PaymentQueryService } from './payment-query.service';
import { PaymentService } from './payment.service';

@ApiTags('payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentService,
    private readonly allocations: AllocationService,
    private readonly queries: PaymentQueryService,
  ) {}

  @Get()
  @Roles(CAPABILITIES['payment.view'])
  @ApiOperation({ summary: 'List payments' })
  async list(@CurrentUser() user: AuthUser, @Query() query: ListPaymentsDto) {
    const { items, total } = await this.queries.list(
      user.organizationId,
      query,
    );
    return paginated(items, {
      page: query.page,
      pageSize: query.pageSize,
      total,
    });
  }

  @Get(':id')
  @Roles(CAPABILITIES['payment.view'])
  @ApiOperation({ summary: 'One payment with allocations and matches' })
  async detail(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return ok(await this.queries.detail(user.organizationId, id));
  }

  @Post()
  @Roles(CAPABILITIES['payment.write'])
  @ApiHeader({ name: IDEMPOTENCY_HEADER, required: false })
  @ApiOperation({ summary: 'Record a payment, optionally allocating it' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreatePaymentDto,
    @IdempotencyKey() key: string | undefined,
    @ReqContext() context: RequestContext,
  ) {
    const id = await this.payments.create(user, body, key, context);
    return ok(await this.queries.detail(user.organizationId, id));
  }

  @Post(':id/allocations')
  @HttpCode(200)
  @Roles(CAPABILITIES['payment.write'])
  @ApiHeader({ name: IDEMPOTENCY_HEADER, required: false })
  @ApiOperation({ summary: 'Apply a payment to invoices' })
  async allocate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AllocateDto,
    @IdempotencyKey() key: string | undefined,
    @ReqContext() context: RequestContext,
  ) {
    await this.allocations.allocate(user, id, body, key, context);
    return ok(await this.queries.detail(user.organizationId, id));
  }

  @Post(':id/allocations/:allocationId/reverse')
  @HttpCode(200)
  @Roles(CAPABILITIES['payment.reverse'])
  @ApiOperation({ summary: 'Reverse an allocation' })
  async reverse(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('allocationId', ParseUUIDPipe) allocationId: string,
    @Body() body: ReasonDto,
    @ReqContext() context: RequestContext,
  ) {
    await this.allocations.reverse(
      user,
      id,
      allocationId,
      body.reason,
      context,
    );
    return ok(await this.queries.detail(user.organizationId, id));
  }

  @Post(':id/void')
  @HttpCode(200)
  @Roles(CAPABILITIES['payment.reverse'])
  @ApiOperation({ summary: 'Void a payment with nothing applied to it' })
  async void(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReasonDto,
    @ReqContext() context: RequestContext,
  ) {
    await this.payments.void(user, id, body.reason, context);
    return ok(await this.queries.detail(user.organizationId, id));
  }
}
