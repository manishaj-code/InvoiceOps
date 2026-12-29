import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID, Matches } from 'class-validator';

export class InvestigateDto {
  @ApiPropertyOptional({ description: 'Only this bank row of the statement' })
  @IsOptional()
  @IsUUID()
  transactionId?: string;
}

export class ConfirmExplanationDto {
  @ApiProperty({ description: 'Id of a proposal returned by investigate' })
  @Matches(/^[0-9a-f]{32}$/, { message: 'proposalId is not valid' })
  proposalId!: string;
}
