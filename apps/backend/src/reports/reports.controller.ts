import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { ReportQueryDto } from './dto/report-query.dto';
import { ReportService } from './report.service';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportService) {}

  @Get()
  @Roles(CAPABILITIES['report.view'])
  @ApiOperation({ summary: 'Reports available to the signed-in user' })
  catalog(@CurrentUser() user: AuthUser) {
    return ok(this.reports.catalog(user));
  }

  @Get(':type')
  @Roles(CAPABILITIES['report.view'])
  @ApiOperation({ summary: 'One report as a JSON page, CSV or XLSX' })
  async report(
    @CurrentUser() user: AuthUser,
    @Param('type') type: string,
    @Query() query: ReportQueryDto,
    @ReqContext() context: RequestContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (query.format === 'json') {
      return this.reports.preview(user, type, query);
    }
    const file = await this.reports.export(
      user,
      type,
      query.format,
      query,
      context,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(file.content, {
      type: file.mimeType,
      length: file.content.length,
      disposition: `attachment; filename="${file.fileName}"`,
    });
  }
}
