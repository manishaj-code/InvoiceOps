import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import {
  IDEMPOTENCY_HEADER,
  IdempotencyKey,
} from '../common/http/idempotency-key';
import { PaginationQueryDto } from '../common/http/pagination';
import { ReqContext } from '../common/http/request-context';
import type { RequestContext } from '../common/http/request-context';
import { ok, paginated } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { boundedMemoryStorage } from '../invoices/upload/bounded-memory.storage';
import { ReasonDto } from '../payments/dto/payment.dto';
import { MAX_CSV_BYTES } from './csv/csv-file';
import { CandidateQueryService } from './candidate-query.service';
import {
  CandidateQueryDto,
  ConfirmExactDto,
  ConfirmMatchDto,
  ImportStatementDto,
  ListTransactionsDto,
  PreviewStatementDto,
  RecordPaymentDto,
  RejectMatchDto,
} from './dto/reconciliation.dto';
import {
  CreateManualTransactionDto,
  UpdateManualTransactionDto,
} from './dto/manual-transaction.dto';
import { ManualTransactionService } from './manual-transaction.service';
import { MatchDecisionService } from './match-decision.service';
import { MatchDismissalService } from './match-dismissal.service';
import { MatchingRunService } from './matching-run.service';
import { ReconciliationQueryService } from './reconciliation-query.service';
import { StatementDeletionService } from './statement-deletion.service';
import { StatementImportService } from './statement-import.service';
import type { StatementUpload } from './statement-import.service';
import { TransactionPaymentService } from './transaction-payment.service';

const CsvUpload = () =>
  UseInterceptors(
    FileInterceptor('file', {
      storage: boundedMemoryStorage(MAX_CSV_BYTES),
      // Beyond this the whole request is aborted (413).
      limits: { files: 1, fields: 5, fileSize: MAX_CSV_BYTES * 5 },
      defParamCharset: 'utf8',
    }),
  );

interface MultipartFile {
  originalname: string;
  size: number;
  buffer: Buffer;
}

const upload = (file: MultipartFile | undefined): StatementUpload | undefined =>
  file && {
    originalName: file.originalname,
    size: file.size,
    buffer: file.buffer,
  };

@ApiTags('reconciliation')
@ApiBearerAuth()
@Controller('reconciliation')
export class ReconciliationController {
  constructor(
    private readonly imports: StatementImportService,
    private readonly deletions: StatementDeletionService,
    private readonly manual: ManualTransactionService,
    private readonly runs: MatchingRunService,
    private readonly decisions: MatchDecisionService,
    private readonly dismissals: MatchDismissalService,
    private readonly fromBank: TransactionPaymentService,
    private readonly queries: ReconciliationQueryService,
    private readonly candidates: CandidateQueryService,
  ) {}

  @Post('preview')
  @HttpCode(200)
  @Roles(CAPABILITIES['bank.import'])
  @CsvUpload()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Parse a statement and suggest a column mapping' })
  async preview(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: MultipartFile | undefined,
    @Body() body: PreviewStatementDto,
  ) {
    return ok(await this.imports.preview(user, upload(file), body));
  }

  @Post('upload')
  @Roles(CAPABILITIES['bank.import'])
  @CsvUpload()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Import a statement' })
  async import(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: MultipartFile | undefined,
    @Body() body: ImportStatementDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.imports.import(user, upload(file), body, context));
  }

  @Get()
  @Roles(CAPABILITIES['recon.manage'])
  @ApiOperation({ summary: 'Imported statements with their counts' })
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ) {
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

  @Get('overview')
  @Roles(CAPABILITIES['recon.manage'])
  @ApiOperation({ summary: 'Counts and amounts of every bank row' })
  async overview(@CurrentUser() user: AuthUser) {
    return ok(await this.queries.overview(user.organizationId));
  }

  @Get('transactions/:id/candidates')
  @Roles(CAPABILITIES['recon.manage'])
  @ApiOperation({ summary: 'Payments a bank row could be matched to by hand' })
  async listCandidates(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CandidateQueryDto,
  ) {
    return ok(
      await this.candidates.list(user.organizationId, id, query.q || undefined),
    );
  }

  @Post('matches/:matchId/reverse')
  @HttpCode(200)
  @Roles(CAPABILITIES['recon.manage'])
  @ApiOperation({ summary: 'Reverse a confirmed match' })
  async reverse(
    @CurrentUser() user: AuthUser,
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Body() body: ReasonDto,
    @ReqContext() context: RequestContext,
  ) {
    await this.dismissals.reverse(user, matchId, body.reason, context);
    return ok({ matchId });
  }

  @Post('transactions')
  @Roles(CAPABILITIES['bank.import'])
  @ApiOperation({ summary: 'Add a bank row by hand' })
  async addTransaction(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateManualTransactionDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.manual.create(user, body, context));
  }

  @Patch('transactions/:id')
  @Roles(CAPABILITIES['bank.import'])
  @ApiOperation({
    summary: 'Correct a hand-entered row with no confirmed match',
  })
  async updateTransaction(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateManualTransactionDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.manual.update(user, id, body, context));
  }

  @Delete('transactions/:id')
  @Roles(CAPABILITIES['bank.import'])
  @ApiOperation({
    summary: 'Remove a hand-entered row with no confirmed match',
  })
  async removeTransaction(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.manual.delete(user, id, context));
  }

  @Post('transactions/:id/record-payment')
  @Roles(CAPABILITIES['payment.write'])
  @ApiHeader({ name: IDEMPOTENCY_HEADER, required: false })
  @ApiOperation({ summary: 'Create a payment from a bank row and match it' })
  async recordPayment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RecordPaymentDto,
    @IdempotencyKey() key: string | undefined,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.fromBank.record(user, id, body, key, context));
  }

  @Get(':id')
  @Roles(CAPABILITIES['recon.manage'])
  @ApiOperation({ summary: 'One statement: bank rows and their suggestions' })
  async detail(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListTransactionsDto,
  ) {
    const { data, total } = await this.queries.detail(
      user.organizationId,
      id,
      query,
    );
    // The statement is one object; only its transactions are paged.
    return {
      ...ok(data),
      meta: { page: query.page, pageSize: query.pageSize, total },
    };
  }

  @Delete(':id')
  @Roles(CAPABILITIES['bank.import'])
  @ApiOperation({
    summary: 'Delete a statement that has no confirmed match',
  })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.deletions.delete(user, id, context));
  }

  @Post(':id/run')
  @HttpCode(200)
  @Roles(CAPABILITIES['recon.manage'])
  @ApiOperation({ summary: 'Suggest matches for the unmatched debits' })
  async run(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.runs.run(user, id, context));
  }

  @Post(':id/match')
  @HttpCode(200)
  @Roles(CAPABILITIES['recon.manage'])
  @ApiHeader({ name: IDEMPOTENCY_HEADER, required: false })
  @ApiOperation({ summary: 'Confirm a suggestion or match by hand' })
  async confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ConfirmMatchDto,
    @IdempotencyKey() key: string | undefined,
    @ReqContext() context: RequestContext,
  ) {
    const matchId = await this.decisions.confirm(
      user,
      id,
      { ...body, idempotencyKey: key },
      context,
    );
    return ok({ matchId });
  }

  @Post(':id/confirm-exact')
  @HttpCode(200)
  @Roles(CAPABILITIES['recon.manage'])
  @ApiOperation({ summary: 'Confirm every exact suggestion of a statement' })
  async confirmExact(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() _body: ConfirmExactDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.decisions.confirmExact(user, id, context));
  }

  @Post(':id/reject-match')
  @HttpCode(200)
  @Roles(CAPABILITIES['recon.manage'])
  @ApiOperation({ summary: 'Reject a suggestion so it is not made again' })
  async reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RejectMatchDto,
    @ReqContext() context: RequestContext,
  ) {
    return ok({
      matchId: await this.dismissals.reject(user, id, body, context),
    });
  }
}
