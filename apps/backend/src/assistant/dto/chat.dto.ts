import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateBy,
  ValidateNested,
} from 'class-validator';
import {
  ASSISTANT_HARD_MAX_INVOICES,
  CHAT_HISTORY_TURNS,
  CHAT_MESSAGE_MAX_CHARS,
} from '../assistant.config';
import {
  COMPARE_MEASURES,
  KPI_DETAILS,
  KPI_INTENTS,
  type CompareMeasure,
  type KpiDetail,
  type KpiIntent,
} from '../kpi/kpi.types';
import { isPeriod } from '../kpi/period';
import {
  SEARCH_CURRENCIES,
  searchSchema,
  type InvoiceSearchQuery,
} from '../search/search.types';
import { bankSearchSchema, type BankSearchQuery } from '../bank/bank.types';

export class ChatTurnDto {
  @ApiProperty({ enum: ['user', 'assistant'] })
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @ApiProperty({ maxLength: CHAT_MESSAGE_MAX_CHARS })
  @IsString()
  @MaxLength(CHAT_MESSAGE_MAX_CHARS)
  text!: string;
}

const IsReportingPeriod = () =>
  ValidateBy({
    name: 'isPeriod',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && isPeriod(value),
      defaultMessage: (args) =>
        `${args?.property} is not a supported reporting period`,
    },
  });

/** The figure answered last, echoed back so "and last month?" can be understood. */
export class KpiContextDto {
  @ApiProperty({ enum: KPI_INTENTS })
  @IsIn(KPI_INTENTS)
  intent!: KpiIntent;

  @ApiPropertyOptional()
  @IsOptional()
  @IsReportingPeriod()
  period?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsReportingPeriod()
  compareTo?: string;

  @ApiPropertyOptional({ enum: COMPARE_MEASURES })
  @IsOptional()
  @IsIn(COMPARE_MEASURES)
  measure?: CompareMeasure;

  @ApiPropertyOptional({ enum: SEARCH_CURRENCIES })
  @IsOptional()
  @IsIn(SEARCH_CURRENCIES)
  currency?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  vendor?: string;

  @ApiPropertyOptional({ enum: ['current_upload'] })
  @IsOptional()
  @IsIn(['current_upload'])
  scope?: 'current_upload';

  @ApiPropertyOptional({ enum: KPI_DETAILS })
  @IsOptional()
  @IsIn(KPI_DETAILS)
  detail?: KpiDetail;
}

/** Invoices named by the last answer, at most this many. */
export const MAX_SELECTED_INVOICES = 10;
/** Bank rows named by the last answer: a page of a search or the rows to handle. */
export const MAX_SELECTED_TRANSACTIONS = 10;

/**
 * What the browser remembers between questions: the ids of the current upload and the last few
 * turns. The server keeps no conversation, and re-checks every id against the organization.
 */
export class ChatContextDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ASSISTANT_HARD_MAX_INVOICES)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  invoiceIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  statementId?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SELECTED_INVOICES)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  selectedInvoiceIds?: string[];

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @ValidateBy({
    name: 'isInvoiceSearch',
    validator: {
      validate: (value: unknown) => searchSchema.safeParse(value).success,
      defaultMessage: () => 'search is not a supported invoice search',
    },
  })
  search?: InvoiceSearchQuery;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SELECTED_TRANSACTIONS)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  selectedTransactionIds?: string[];

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @ValidateBy({
    name: 'isBankSearch',
    validator: {
      validate: (value: unknown) => bankSearchSchema.safeParse(value).success,
      defaultMessage: () => 'bankSearch is not a supported bank row search',
    },
  })
  bankSearch?: BankSearchQuery;

  @ApiPropertyOptional({ type: [ChatTurnDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CHAT_HISTORY_TURNS)
  @ValidateNested({ each: true })
  @Type(() => ChatTurnDto)
  history?: ChatTurnDto[];

  @ApiPropertyOptional({ type: KpiContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => KpiContextDto)
  kpi?: KpiContextDto;
}

export class ChatRequestDto {
  @ApiProperty({ maxLength: CHAT_MESSAGE_MAX_CHARS })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(CHAT_MESSAGE_MAX_CHARS)
  message!: string;

  @ApiPropertyOptional({ type: ChatContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ChatContextDto)
  context?: ChatContextDto;
}
