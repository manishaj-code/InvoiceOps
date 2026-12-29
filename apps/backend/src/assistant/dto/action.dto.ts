import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { RECON_ACTIONS, type ReconAction } from '../recon/recon.types';
import { MAX_SPLIT } from '../recon/split';
import {
  ASSISTANT_ACTIONS,
  type AssistantAction,
} from '../workflow/invoice-workflow';

// A token holds a few ids and a hash; anything much longer is not one of ours.
const TOKEN_MAX_CHARS = 1500;

const ALL_ACTIONS = [...ASSISTANT_ACTIONS, ...RECON_ACTIONS];
const INVOICE_ACTIONS: string[] = [
  'submit',
  'approve',
  'record_payment',
  'allocate',
];

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ProposeActionDto {
  @ApiProperty({ enum: ALL_ACTIONS })
  @IsIn(ALL_ACTIONS)
  action!: AssistantAction | ReconAction;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'submit, approve, record_payment, allocate',
  })
  @ValidateIf(
    (dto: ProposeActionDto) =>
      dto.invoiceId !== undefined ||
      (INVOICE_ACTIONS.includes(dto.action) && !dto.invoiceIds),
  )
  @IsUUID()
  invoiceId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    isArray: true,
    description: 'record_payment, allocate: split across these, in order',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_SPLIT)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  invoiceIds?: string[];

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Reconciliation actions',
  })
  @ValidateIf((dto: ProposeActionDto) =>
    (RECON_ACTIONS as readonly string[]).includes(dto.action),
  )
  @IsUUID()
  statementId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  transactionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  matchId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  paymentId?: string;
}

export class ConfirmActionDto {
  @ApiProperty({ description: 'The token of the confirmation card' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(TOKEN_MAX_CHARS)
  token!: string;

  @ApiPropertyOptional({ description: 'Required to reject a suggestion' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}
