import { cn } from "cn";
import { Download } from "lucide-react";
import { Link } from "react-router";
import { TONE_CLASSES } from "@/components/app/status-tones";
import { Button } from "@/components/ui/button";
import type { AssistantAction } from "@/types/assistant";
import type {
  BankSearchQuery,
  ChatCard,
  InvoiceSearchQuery,
  ReconTarget,
} from "@/types/assistant-chat";
import { InvoiceListCard } from "./InvoiceListCard";
import { BankSearchCardView } from "./BankSearchCardView";
import { ComparisonCardView } from "./ComparisonCardView";
import { ReconHistoryCardView } from "./ReconHistoryCardView";
import { ConfirmationCard } from "./ConfirmationCard";
import { DefinitionCard } from "./DefinitionCard";
import { InvoiceDetailCardView } from "./InvoiceDetailCardView";
import { DuplicatesCard } from "./DuplicatesCard";
import { KpiCard } from "./KpiCard";
import { ReconConfirmationCard } from "./ReconConfirmationCard";
import { StatementCard } from "./StatementCard";
import { TransactionsCard } from "./TransactionsCard";
import { SuggestionButtons } from "./SuggestionButtons";
import { UploadStatusCard } from "./UploadStatusCard";

export interface CardActions {
  locale: string;
  /** False while a question is being answered. */
  idle: boolean;
  /** False when there is no upload left to export. */
  canDownload: boolean;
  downloading: boolean;
  onAsk: (question: string) => void;
  /** The next page of the search a card shows, which need not be the latest one. */
  onNextPage: (search: InvoiceSearchQuery) => void;
  onNextBankPage: (search: BankSearchQuery) => void;
  onShowTransaction: (transactionId: string) => void;
  onDownload: () => void;
  onPropose: (action: AssistantAction, invoiceId: string) => void;
  onCompareDuplicates: (invoiceId: string) => void;
  onProposeRecon: (target: ReconTarget) => void;
}

/** One result of the assistant. Every card is built from what the server returned. */
export function CardView({
  card,
  actions,
}: {
  card: ChatCard;
  actions: CardActions;
}) {
  switch (card.type) {
    case "kpi":
      return <KpiCard card={card} locale={actions.locale} />;
    case "invoices":
      return <InvoiceListCard card={card} actions={actions} />;
    case "invoice_detail":
      return <InvoiceDetailCardView card={card} actions={actions} />;
    case "bank_search":
      return <BankSearchCardView card={card} actions={actions} />;
    case "comparison":
      return (
        <ComparisonCardView
          card={card}
          locale={actions.locale}
          busy={!actions.idle}
          onPropose={actions.onProposeRecon}
        />
      );
    case "recon_history":
      return <ReconHistoryCardView card={card} locale={actions.locale} />;
    case "statement":
      return (
        <StatementCard
          card={card}
          busy={!actions.idle}
          onPropose={actions.onProposeRecon}
        />
      );
    case "transactions":
      return (
        <TransactionsCard
          statementId={card.statementId}
          total={card.total}
          transactions={card.transactions}
          locale={actions.locale}
          busy={!actions.idle}
          onPropose={actions.onProposeRecon}
        />
      );
    case "recon_confirmation":
      return <ReconConfirmationCard card={card} />;
    case "duplicates":
      return <DuplicatesCard card={card} locale={actions.locale} />;
    case "confirmation":
      return <ConfirmationCard card={card} locale={actions.locale} />;
    case "text":
      return (
        <div
          className={cn(
            "rounded-lg px-3 py-2 text-sm",
            card.tone === "warning" ? TONE_CLASSES.warning : "bg-muted",
          )}
        >
          <p>{card.text}</p>
          {card.links && (
            <ul className="mt-1 space-y-1">
              {card.links.map(({ label, to }) => (
                <li key={to}>
                  <Link className="underline underline-offset-2" to={to}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    case "help":
      return (
        <div className="space-y-2 text-sm">
          <p className="font-medium">{card.title}</p>
          <SuggestionButtons
            label="Questions you can ask"
            questions={card.questions}
            disabled={!actions.idle}
            onAsk={actions.onAsk}
          />
        </div>
      );
    case "clarification":
      return (
        <div className="space-y-2 text-sm">
          <p className="font-medium">{card.question}</p>
          {card.choices.length > 0 && (
            <SuggestionButtons
              label="Choose one"
              questions={card.choices}
              disabled={!actions.idle}
              onAsk={actions.onAsk}
            />
          )}
        </div>
      );
    case "definition":
      return <DefinitionCard card={card} />;
    case "upload_status":
      return <UploadStatusCard card={card} locale={actions.locale} />;
    case "download":
      return (
        <div className="space-y-2 text-sm">
          <p>{card.message}</p>
          <Button
            type="button"
            size="sm"
            disabled={
              !card.ready || !actions.canDownload || actions.downloading
            }
            onClick={actions.onDownload}
          >
            <Download aria-hidden /> Download Excel
          </Button>
        </div>
      );
  }
}
