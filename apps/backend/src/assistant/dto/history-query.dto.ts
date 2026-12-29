import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDate, IsInt, IsOptional, Max, Min } from 'class-validator';

export const HISTORY_PAGE_MAX = 100;
export const HISTORY_PAGE_DEFAULT = 50;

export class HistoryQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: HISTORY_PAGE_MAX,
    default: HISTORY_PAGE_DEFAULT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(HISTORY_PAGE_MAX)
  limit?: number;

  @ApiPropertyOptional({
    description:
      'Only entries older than this time (the previous page nextBefore)',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  before?: Date;
}
