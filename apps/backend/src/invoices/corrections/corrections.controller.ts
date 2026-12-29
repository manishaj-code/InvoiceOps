import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { ReqContext } from '../../common/http/request-context';
import type { RequestContext } from '../../common/http/request-context';
import { ok } from '../../common/http/response';
import { CAPABILITIES } from '../../common/permissions';
import { CorrectInvoiceDto } from './dto/correct-invoice.dto';
import { ReviewFieldsDto } from './dto/review-fields.dto';
import { InvoiceCorrectionService } from './invoice-correction.service';
import { InvoiceReviewService } from './invoice-review.service';

@ApiTags('invoices')
@ApiBearerAuth()
@Controller('invoices')
export class CorrectionsController {
  constructor(
    private readonly corrections: InvoiceCorrectionService,
    private readonly reviews: InvoiceReviewService,
  ) {}

  @Patch(':id')
  @Roles(CAPABILITIES['invoice.correct'])
  @ApiOperation({ summary: 'Correct fields and line items' })
  async correct(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CorrectInvoiceDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.corrections.correct(user, id, body, context));
  }

  @Post(':id/fields/review')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.correct'])
  @ApiOperation({
    summary: 'Mark flagged extracted fields as reviewed',
    description:
      'Confirms the readings as they stand. Only the review warning (R001) of these fields clears; other validation failures are unchanged.',
  })
  async markReviewed(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReviewFieldsDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.reviews.markReviewed(user, id, body, context));
  }
}
