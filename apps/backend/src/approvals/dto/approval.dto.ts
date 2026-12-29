import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/http/pagination';
import { trim } from '../../common/http/trim';

const MAX_COMMENT = 1000;

class VersionedDecisionDto {
  @ApiPropertyOptional({
    description: 'Invoice version the decision was taken on; older is 409',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number;
}

export class ApproveDto extends VersionedDecisionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_COMMENT)
  comment?: string;
}

/** Rejecting and reopening must say why. */
export class CommentedDecisionDto extends VersionedDecisionDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_COMMENT)
  comment!: string;
}

export const REVIEW_QUEUES = ['approver', 'accountant'] as const;
export type ReviewQueue = (typeof REVIEW_QUEUES)[number];

export class ApprovalQueueDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: REVIEW_QUEUES })
  @IsOptional()
  @IsIn(REVIEW_QUEUES)
  queue?: ReviewQueue;
}
