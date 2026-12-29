import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { FIELD_KEYS } from '../../../extraction/persistence/field-catalogue';

const MAX_LINES = 500;
const MAX_TEXT = 1000;
const MAX_NUMBER_TEXT = 40;

export class FieldChangeDto {
  @ApiProperty({ enum: FIELD_KEYS })
  @IsIn(FIELD_KEYS)
  fieldKey!: string;

  @ApiProperty({ nullable: true, description: 'null clears the value' })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(MAX_TEXT)
  value!: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

/** One line as it should be afterwards; an omitted or null value is empty. */
export class LineInputDto {
  @ApiPropertyOptional({ description: 'Absent for a new line' })
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsOptional() @IsString() @MaxLength(MAX_TEXT) description?: string | null;
  @IsOptional() @IsString() @MaxLength(MAX_NUMBER_TEXT) unit?: string | null;
  @IsOptional() @IsString() @MaxLength(MAX_NUMBER_TEXT) quantity?:
    string | null;
  @IsOptional() @IsString() @MaxLength(MAX_NUMBER_TEXT) unitPrice?:
    string | null;
  @IsOptional() @IsString() @MaxLength(MAX_NUMBER_TEXT) discount?:
    string | null;
  @IsOptional() @IsString() @MaxLength(MAX_NUMBER_TEXT) taxRate?: string | null;
  @IsOptional() @IsString() @MaxLength(MAX_NUMBER_TEXT) taxAmount?:
    string | null;
  @IsOptional() @IsString() @MaxLength(MAX_NUMBER_TEXT) lineTotal?:
    string | null;
}

export class CorrectInvoiceDto {
  @ApiProperty({ description: 'Invoice version the change was made against' })
  @IsInt()
  @Min(1)
  version!: number;

  @ApiPropertyOptional({ type: [FieldChangeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(FIELD_KEYS.length)
  @ValidateNested({ each: true })
  @Type(() => FieldChangeDto)
  fields?: FieldChangeDto[];

  @ApiPropertyOptional({
    type: [LineInputDto],
    description: 'The complete list of lines, in order',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => LineInputDto)
  lineItems?: LineInputDto[];
}
