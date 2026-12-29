import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MatchClass, PaymentMethod, TxnReconState } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/http/pagination';
import { AllocationItemDto } from '../../payments/dto/payment.dto';
import { FINDING_CODES } from '../findings/category';
import type { FindingCode } from '../findings/category';

const AMOUNT = /^\d{1,16}(\.\d{1,2})?$/;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Multipart text fields; the mapping is JSON and is checked against the file. */
export class PreviewStatementDto {
  @ApiPropertyOptional({ description: 'JSON column mapping' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  columnMapping?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  accountLabel?: string;
}

export class ImportStatementDto extends PreviewStatementDto {
  @ApiProperty({ description: 'JSON column mapping' })
  @IsNotEmpty()
  declare columnMapping: string;
}

export class ListTransactionsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TxnReconState })
  @IsOptional()
  @IsEnum(TxnReconState)
  state?: TxnReconState;

  @ApiPropertyOptional({
    enum: MatchClass,
    description: 'Class of the strongest open suggestion',
  })
  @IsOptional()
  @IsEnum(MatchClass)
  matchClass?: MatchClass;

  @ApiPropertyOptional({ enum: FINDING_CODES })
  @IsOptional()
  @IsIn(FINDING_CODES)
  category?: FindingCode;
}

export class CandidateQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class ConfirmMatchDto {
  @ApiProperty()
  @IsUUID()
  bankTransactionId!: string;

  @ApiProperty()
  @IsUUID()
  paymentId!: string;

  @ApiPropertyOptional({
    example: '350.00',
    description: 'Defaults to the smaller unmatched amount of the two',
  })
  @IsOptional()
  @Matches(AMOUNT, {
    message: 'amount must be a decimal string with at most 2 decimals',
  })
  amount?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

/** Either `matchId`, or the pair. */
export class RejectMatchDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  matchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  bankTransactionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  paymentId?: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class ConfirmExactDto {
  @ApiProperty({
    description: 'Must be true: the user asked for every exact match',
  })
  @Equals(true, { message: 'confirm must be true' })
  confirm!: boolean;
}

export class RecordPaymentDto {
  @ApiProperty()
  @IsUUID()
  vendorId!: string;

  @ApiPropertyOptional({ enum: PaymentMethod })
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  @ApiPropertyOptional({ description: 'Defaults to the bank reference' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({ type: [AllocationItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AllocationItemDto)
  allocations?: AllocationItemDto[];

  @ApiPropertyOptional()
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
