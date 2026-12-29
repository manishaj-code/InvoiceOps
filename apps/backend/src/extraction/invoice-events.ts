// In-process domain events of the pipeline. Validation and duplicate detection
// subscribe in 5A.
import { Injectable } from '@nestjs/common';

export interface InvoiceProcessedEvent {
  organizationId: string;
  invoiceId: string;
  jobId: string;
  attempt: number;
}

type Listener = (event: InvoiceProcessedEvent) => Promise<void>;

@Injectable()
export class InvoiceEvents {
  private readonly listeners: Listener[] = [];

  onProcessed(listener: Listener): void {
    this.listeners.push(listener);
  }

  /**
   * Listeners run in order and their errors reach the caller, so the job retries
   * instead of finishing with a step silently missing. They must be rerun-safe.
   */
  async emitProcessed(event: InvoiceProcessedEvent): Promise<void> {
    for (const listener of this.listeners) await listener(event);
  }
}
