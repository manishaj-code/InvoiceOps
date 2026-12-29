import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import {
  ReqContext,
  type RequestContext,
} from '../common/http/request-context';
import { ok } from '../common/http/response';
import { CAPABILITIES } from '../common/permissions';
import { ChatService } from './chat/chat.service';
import { QUICK_QUESTIONS } from './chat/intents';
import { InterpreterService } from './chat/interpreter/interpreter.service';
import { ChatRequestDto } from './dto/chat.dto';
import { HISTORY_PAGE_DEFAULT, HistoryQueryDto } from './dto/history-query.dto';
import { HistoryService } from './history/history.service';

/**
 * The conversation. Same capability as the assistant itself: whoever can upload invoices.
 * Admin and Accountant only; an Approver has no assistant, in the UI or here.
 */
@ApiTags('assistant')
@ApiBearerAuth()
@Controller('assistant')
export class AssistantChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly interpreter: InterpreterService,
    private readonly history: HistoryService,
  ) {}

  @Get('suggestions')
  @Roles(CAPABILITIES['invoice.upload'])
  @ApiOperation({
    summary:
      'Questions the assistant can answer today, and how questions are read (language model or built-in rules)',
  })
  async suggestions() {
    return ok({
      questions: [...QUICK_QUESTIONS],
      interpreter: await this.interpreter.kind(),
    });
  }

  @Post('chat')
  @HttpCode(200)
  @Roles(CAPABILITIES['invoice.upload'])
  // No message limit (user decision, 2026-12-23), so the app-wide limit is skipped too.
  @SkipThrottle()
  @ApiOperation({
    summary:
      'Ask the assistant a question about the current upload; answered with result cards',
  })
  async ask(@CurrentUser() user: AuthUser, @Body() body: ChatRequestDto) {
    const reply = await this.chat.reply(user, body);
    await this.history.record(user, body.message, reply);
    return ok(reply);
  }

  @Get('history')
  @Roles(CAPABILITIES['invoice.upload'])
  @ApiOperation({
    summary:
      'Your earlier questions and answers, newest first, in pages; the browser groups them by date',
  })
  async chatHistory(
    @CurrentUser() user: AuthUser,
    @Query() query: HistoryQueryDto,
  ) {
    return ok(
      await this.history.list(
        user,
        query.limit ?? HISTORY_PAGE_DEFAULT,
        query.before,
      ),
    );
  }

  @Delete('history')
  @Roles(CAPABILITIES['invoice.upload'])
  @ApiOperation({
    summary:
      'Delete your own saved questions and answers. Invoices, payments and the audit history are not touched',
  })
  async clearHistory(
    @CurrentUser() user: AuthUser,
    @ReqContext() context: RequestContext,
  ) {
    return ok(await this.history.clear(user, context));
  }
}
