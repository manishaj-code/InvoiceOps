import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { ASSISTANT_HARD_MAX_INVOICES } from '../assistant.config';

/** `?invoiceIds=a,b` or a repeated `invoiceIds` parameter. */
const toList = ({ value }: { value: unknown }) =>
  typeof value === 'string'
    ? value
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
    : value;

/** What a run is made of: the client keeps these ids, the server keeps no run. */
export class AssistantQueryDto {
  @ApiProperty({
    type: String,
    description: `Comma-separated invoice ids (1-${ASSISTANT_HARD_MAX_INVOICES})`,
  })
  @Transform(toList)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ASSISTANT_HARD_MAX_INVOICES)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  invoiceIds!: string[];

  @ApiPropertyOptional({ description: 'Statement imported by the run' })
  @IsOptional()
  @IsUUID()
  statementId?: string;
}
