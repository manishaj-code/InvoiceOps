import { ApiPropertyOptional } from '@nestjs/swagger';
import { EmailMessageStatus } from '@prisma/client';
import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../common/http/pagination';

export class ListEmailMessagesDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: Object.values(EmailMessageStatus) })
  @IsOptional()
  @IsIn(Object.values(EmailMessageStatus))
  status?: EmailMessageStatus;
}
