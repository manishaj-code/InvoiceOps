import { Module } from '@nestjs/common';
import { InvoicesModule } from '../invoices/invoices.module';
import { IntakeScheduler } from './intake/intake.scheduler';
import { MailboxCheckService } from './intake/mailbox-check.service';
import { MessageImporter } from './intake/message-import.service';
import { MessageRecorder } from './intake/message-recorder.service';
import { EmailMessagesController } from './messages/messages.controller';
import { EmailMessagesService } from './messages/messages.service';
import { ImapProvider } from './providers/imap.provider';
import { MAIL_PROVIDER } from './providers/mail-provider';
import { EmailSettingsController } from './settings/email-settings.controller';
import { EmailSettingsService } from './settings/email-settings.service';
import { MailboxConnectionService } from './settings/mailbox-connection.service';

@Module({
  imports: [InvoicesModule],
  controllers: [EmailSettingsController, EmailMessagesController],
  providers: [
    EmailSettingsService,
    MailboxConnectionService,
    MessageRecorder,
    MessageImporter,
    MailboxCheckService,
    IntakeScheduler,
    EmailMessagesService,
    { provide: MAIL_PROVIDER, useClass: ImapProvider },
  ],
})
export class EmailIntakeModule {}
