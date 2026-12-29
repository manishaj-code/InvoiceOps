import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod, PaymentRecordStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/http/pagination';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^\d{1,16}(\.\d{1,2})?$/;
const SIGNED_AMOUNT = /^-?\d{1,16}(\.\d{1,2})?$/;
const CURRENCY = /^[A-Z]{3}$/;
const MAX_ALLOCATIONS = 100;
const AMOUNT_MESSAGE =
  'amount must be a decimal string with at most 2 decimals';

export const ALLOCATION_FILTERS = ['UNALLOCATED', 'ALLOCATED'] as const;
export type AllocationFilter = (typeof ALLOCATION_FILTERS)[number];

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class AllocationItemDto {
  @ApiProperty()
  @IsUUID()
  invoiceId!: string;

  @ApiProperty({ example: '400.00' })
  @Matches(AMOUNT, { message: AMOUNT_MESSAGE })
  amount!: string;
}

class OverpaymentDto {
  @ApiPropertyOptional({
    description: 'Allow more than the invoice owes; needs a reason',
  })
  @IsOptional()
  @IsBoolean()
  allowOverpayment?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class AllocateDto extends OverpaymentDto {
  @ApiProperty({ type: [AllocationItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ALLOCATIONS)
  @ValidateNested({ each: true })
  @Type(() => AllocationItemDto)
  allocations!: AllocationItemDto[];
}

export class CreatePaymentDto extends OverpaymentDto {
  @ApiProperty()
  @IsUUID()
  vendorId!: string;

  @ApiProperty({ example: '2026-12-17' })
  @Matches(DATE_ONLY, { message: 'paymentDate must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  paymentDate!: string;

  @ApiProperty({ example: '1000.00' })
  @Matches(AMOUNT, { message: AMOUNT_MESSAGE })
  amount!: string;

  @ApiProperty({ example: 'USD' })
  @Matches(CURRENCY, { message: 'currency must be a three-letter code' })
  currency!: string;

  @ApiPropertyOptional({ enum: PaymentMethod })
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  bankTxnRef?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({ type: [AllocationItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ALLOCATIONS)
  @ValidateNested({ each: true })
  @Type(() => AllocationItemDto)
  allocations?: AllocationItemDto[];
}

/** Reversal and void: the reason is mandatory and audited. */
export class ReasonDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class AdjustmentDto extends ReasonDto {
  @ApiProperty({
    example: '25.00',
    description: 'Signed; a positive amount reduces what is owed',
  })
  @Matches(SIGNED_AMOUNT, { message: AMOUNT_MESSAGE })
  amount!: string;
}

export class ListPaymentsDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  vendorId?: string;

  @ApiPropertyOptional({ enum: PaymentRecordStatus })
  @IsOptional()
  @IsEnum(PaymentRecordStatus)
  status?: PaymentRecordStatus;

  @ApiPropertyOptional({ enum: ALLOCATION_FILTERS })
  @IsOptional()
  @IsIn(ALLOCATION_FILTERS)
  allocation?: AllocationFilter;

  @ApiPropertyOptional({ description: 'Payment date from, YYYY-MM-DD' })
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'from must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ description: 'Payment date to (inclusive)' })
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'to must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  to?: string;
}
