import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  Min,
} from 'class-validator';
import { FIELD_KEYS } from '../../../extraction/persistence/field-catalogue';

export class ReviewFieldsDto {
  @ApiProperty({ description: 'Invoice version the person was looking at' })
  @IsInt()
  @Min(1)
  version!: number;

  @ApiPropertyOptional({
    enum: FIELD_KEYS,
    isArray: true,
    description:
      'Fields to confirm. Omitted: every field that is flagged for review.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(FIELD_KEYS.length)
  @IsIn(FIELD_KEYS, { each: true })
  fieldKeys?: string[];
}
