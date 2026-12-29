// Bank rows typed in by hand (docs/16 "Add a transaction").
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export const DIRECTIONS = ['DEBIT', 'CREDIT'] as const;
export type Direction = (typeof DIRECTIONS)[number];

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateManualTransactionDto {
  @ApiProperty({ example: '2026-12-18', description: 'YYYY-MM-DD' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'txnDate must be YYYY-MM-DD' })
  txnDate!: string;

  @ApiProperty({
    enum: DIRECTIONS,
    description: 'DEBIT is money out, CREDIT is money in',
  })
  @IsIn(DIRECTIONS)
  direction!: Direction;

  @ApiProperty({
    example: '1250.50',
    description: 'Positive, at most 2 decimals',
  })
  @Matches(/^\d{1,16}(\.\d{1,2})?$/, {
    message: 'amount must be a positive decimal with at most 2 decimals',
  })
  amount!: string;

  @ApiPropertyOptional({
    example: 'INR',
    description: 'Defaults to the base currency',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a 3-letter code' })
  currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  reference?: string;

  @ApiPropertyOptional({ description: 'The bank’s own transaction id' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  externalTxnId?: string;

  @ApiPropertyOptional({
    description: 'Enter a row that looks identical to one already held',
  })
  @IsOptional()
  @IsBoolean()
  allowDuplicate?: boolean;
}

export class CreateManualTransactionDto extends UpdateManualTransactionDto {
  @ApiProperty({ example: 'HDFC Current account' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  accountLabel!: string;
}
