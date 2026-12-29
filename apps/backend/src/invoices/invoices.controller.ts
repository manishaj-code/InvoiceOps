import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import type { Env } from '../common/config/env';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok, paginated } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { ListInvoicesDto } from './dto/list-invoices.dto';
import { InvoiceDocumentService } from './invoice-document.service';
import { InvoiceProcessingService } from './invoice-processing.service';
import { InvoiceQueryService } from './invoice-query.service';
import { InvoiceUploadService } from './upload/invoice-upload.service';
import {
  MAX_FILES_PER_UPLOAD,
  UPLOAD_FIELD,
  UPLOAD_RATE_LIMIT,
  uploadLimits,
} from './upload/upload.config';

interface MultipartFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@ApiTags('invoices')
@ApiBearerAuth()
@Controller('invoices')
export class InvoicesController {
  constructor(
    private readonly queries: InvoiceQueryService,
    private readonly uploads: InvoiceUploadService,
    private readonly documents: InvoiceDocumentService,
    private readonly processing: InvoiceProcessingService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Post('upload')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.upload'])
  @Throttle({ default: UPLOAD_RATE_LIMIT })
  @UseInterceptors(FilesInterceptor(UPLOAD_FIELD, MAX_FILES_PER_UPLOAD))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        [UPLOAD_FIELD]: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiOperation({ summary: 'Upload invoice documents (one result per file)' })
  async upload(
    @CurrentUser() user: AuthUser,
    @UploadedFiles() files: MultipartFile[] | undefined,
    @ReqContext() context: RequestContext,
  ) {
    const candidates = (files ?? []).map((file) => ({
      originalName: file.originalname,
      declaredMimeType: file.mimetype,
      size: file.size,
      buffer: file.buffer,
    }));
    return ok(await this.uploads.upload(user, candidates, context));
  }

  // Declared before ':id', which would otherwise capture the path.
  @Get('upload-limits')
  @Roles(CAPABILITIES['invoice.upload'])
  @ApiOperation({ summary: 'Largest file and batch accepted by upload' })
  limits() {
    return ok(uploadLimits(this.config));
  }

  @Get()
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: 'Search, filter and page invoices' })
  async list(@CurrentUser() user: AuthUser, @Query() query: ListInvoicesDto) {
    const { items, total } = await this.queries.list(
      user.organizationId,
      query,
    );
    return paginated(items, {
      page: query.page,
      pageSize: query.pageSize,
      total,
    });
  }

  @Get(':id')
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: 'Invoice with statuses, document and latest job' })
  async detail(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return ok(await this.queries.detail(user.organizationId, id));
  }

  @Get(':id/job')
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: 'Processing job stage, status and past attempts' })
  async job(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return ok(await this.queries.job(user.organizationId, id));
  }

  @Get(':id/activity')
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: 'Audit and approval history, newest first' })
  async activity(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return ok(await this.queries.activity(user.organizationId, id));
  }

  @Get(':id/document')
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: 'Stream the original document' })
  async document(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('download') download: string | undefined,
    @ReqContext() context: RequestContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.documents.open(user, id, context);
    res.setHeader('Cache-Control', 'private, no-store');
    const disposition = download === '1' ? 'attachment' : 'inline';
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      length: file.sizeBytes,
      disposition: `${disposition}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  }

  @Get(':id/document/signed-url')
  @Roles(CAPABILITIES['invoice.view'])
  @ApiOperation({ summary: 'Short-lived URL for the original document' })
  async signedUrl(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.documents.signedUrl(user, id, context));
  }

  @Post(':id/process')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.process'])
  @ApiOperation({ summary: 'Queue extraction (idempotent while in flight)' })
  async process(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.processing.queue(user, id, 'process', context));
  }

  @Post(':id/retry')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.process'])
  @ApiOperation({ summary: 'Retry a failed extraction' })
  async retry(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.processing.queue(user, id, 'retry', context));
  }
}
