import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { AppException } from '../../common/exceptions/app.exception';
import { ok } from '../../common/http/response';
import { CAPABILITIES } from '../../common/permissions';
import { ExtractionQueryService } from './extraction-query.service';

@ApiTags('invoices')
@ApiBearerAuth()
@Controller('invoices')
export class ExtractionController {
  constructor(private readonly extractions: ExtractionQueryService) {}

  @Get(':id/extraction')
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: 'Extracted fields, line items and taxes' })
  @ApiQuery({
    name: 'raw',
    required: false,
    description: '1 adds the provider response (administrators only)',
  })
  async get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('raw') raw: string | undefined,
  ) {
    const includeRaw = raw === '1';
    if (includeRaw && user.role !== Role.ADMIN) {
      throw new AppException(
        'FORBIDDEN',
        'Only administrators can read the provider response',
      );
    }
    return ok(await this.extractions.get(user.organizationId, id, includeRaw));
  }
}
