import { ApiProperty } from '@nestjs/swagger';
import { DuplicateDecision } from '@prisma/client';
import { IsIn } from 'class-validator';

const DECISIONS = [
  DuplicateDecision.CONFIRMED_DUPLICATE,
  DuplicateDecision.DISMISSED,
] as const;

export class DecideDuplicateDto {
  @ApiProperty({ enum: DECISIONS })
  @IsIn(DECISIONS)
  decision!: (typeof DECISIONS)[number];
}
