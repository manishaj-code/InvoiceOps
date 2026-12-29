import {
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import type { Env } from '../common/config/env';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { UPLOAD_RATE_LIMIT } from '../invoices/upload/upload.config';
import { AssistantExportService } from './assistant-export.service';
import { AssistantResultsService } from './assistant-results.service';
import { AssistantRunService } from './assistant-run.service';
import {
  ASSISTANT_HARD_MAX_INVOICES,
  assistantLimits,
  INVOICE_FIELD,
  STATEMENT_FIELD,
} from './assistant.config';
import { AssistantQueryDto } from './dto/assistant.dto';

interface MultipartFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

type Uploaded = Partial<Record<string, MultipartFile[]>> | undefined;

@ApiTags('assistant')
@ApiBearerAuth()
@Controller('assistant')
export class AssistantController {
  constructor(
    private readonly runs: AssistantRunService,
    private readonly results: AssistantResultsService,
    private readonly exports: AssistantExportService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get('limits')
  @Roles(CAPABILITIES['invoice.upload'])
  @ApiOperation({ summary: 'Largest batch and file sizes a run accepts' })
  limits() {
    return ok(assistantLimits(this.config));
  }

  @Post('runs')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.upload'])
  @Throttle({ default: UPLOAD_RATE_LIMIT })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: INVOICE_FIELD, maxCount: ASSISTANT_HARD_MAX_INVOICES },
      { name: STATEMENT_FIELD, maxCount: 1 },
    ]),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        [INVOICE_FIELD]: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
        [STATEMENT_FIELD]: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOperation({
    summary:
      'Start a run: upload invoices for extraction and optionally a bank statement CSV',
  })
  async start(
    @CurrentUser() user: AuthUser,
    @UploadedFiles() files: Uploaded,
    @ReqContext() context: RequestContext,
  ) {
    const invoices = (files?.[INVOICE_FIELD] ?? []).map((file) => ({
      originalName: file.originalname,
      declaredMimeType: file.mimetype,
      size: file.size,
      buffer: file.buffer,
    }));
    const statement = files?.[STATEMENT_FIELD]?.[0];
    return ok(
      await this.runs.start(
        user,
        invoices,
        statement && {
          originalName: statement.originalname,
          size: statement.size,
          buffer: statement.buffer,
        },
        context,
      ),
    );
  }

  @Get('results')
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({
    summary:
      'Progress, extracted details and the reconciliation proposal of a run',
  })
  async progress(
    @CurrentUser() user: AuthUser,
    @Query() query: AssistantQueryDto,
  ) {
    return ok(
      await this.results.load(user, query.invoiceIds, query.statementId),
    );
  }

  @Get('export')
  @Roles(CAPABILITIES['report.export'])
  @ApiOperation({ summary: 'Excel file with every extracted detail of a run' })
  async download(
    @CurrentUser() user: AuthUser,
    @Query() query: AssistantQueryDto,
    @ReqContext() context: RequestContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.exports.export(
      user,
      query.invoiceIds,
      query.statementId,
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
