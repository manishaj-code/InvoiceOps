import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ApprovalStatus,
  PaymentStatus,
  ProcessingStatus,
  ReviewStatus,
} from '@prisma/client';
import {
  IsEnum,
  IsIn,
  IsISO8601,
  IsOptional,
  IsUUID,
  Matches,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/http/pagination';
import { DISPLAY_STATUSES } from '../display-status';
import type { DisplayStatus } from '../display-status';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^-?\d{1,16}(\.\d{1,2})?$/;

export class ListInvoicesDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: DISPLAY_STATUSES })
  @IsOptional()
  @IsIn(DISPLAY_STATUSES)
  displayStatus?: DisplayStatus;

  @ApiPropertyOptional({ enum: ProcessingStatus })
  @IsOptional()
  @IsEnum(ProcessingStatus)
  processingStatus?: ProcessingStatus;

  @ApiPropertyOptional({ enum: ReviewStatus })
  @IsOptional()
  @IsEnum(ReviewStatus)
  reviewStatus?: ReviewStatus;

  @ApiPropertyOptional({ enum: ApprovalStatus })
  @IsOptional()
  @IsEnum(ApprovalStatus)
  approvalStatus?: ApprovalStatus;

  @ApiPropertyOptional({ enum: PaymentStatus })
  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  vendorId?: string;

  @ApiPropertyOptional({ description: 'Invoice date from, YYYY-MM-DD' })
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'from must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ description: 'Invoice date to (inclusive)' })
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'to must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({ description: 'Total amount from, decimal string' })
  @IsOptional()
  @Matches(AMOUNT, { message: 'amountMin must be a decimal amount' })
  amountMin?: string;

  @ApiPropertyOptional({ description: 'Total amount to (inclusive)' })
  @IsOptional()
  @Matches(AMOUNT, { message: 'amountMax must be a decimal amount' })
  amountMax?: string;
}
