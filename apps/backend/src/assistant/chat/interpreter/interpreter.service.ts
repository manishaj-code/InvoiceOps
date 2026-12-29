// Chooses the interpreter from what the AI service reports: Bedrock on the AWS pipeline, Groq
// when it has a key and AWS is off, otherwise the rules. An unreachable service also means the
// rules, so the chat never needs a model and never calls AWS when AWS is switched off.
import { Injectable, Logger } from '@nestjs/common';
import { AiServiceError } from '../../../extraction/ai-client';
import { inheritFrom, preferPaymentList } from '../../kpi/kpi-rules';
import { applySearchRules } from '../../search/search-reading';
import { readBankQuestion } from '../../bank/bank-reading';
import { readReconciliation } from '../../recon/recon-reading';
import { ProviderStatusService } from '../../../extraction/provider-status.service';
import { ModelInterpreter } from './model-interpreter';
import { readWithRules } from './rule-interpreter';
import type { InterpretInput, Interpreted } from './types';

export const MODEL_UNAVAILABLE_NOTICE =
  'The language model could not be reached, so a simpler reading of your question was used.';

@Injectable()
export class InterpreterService {
  private readonly logger = new Logger(InterpreterService.name);

  constructor(
    private readonly status: ProviderStatusService,
    private readonly model: ModelInterpreter,
  ) {}

  /** How questions are read right now; shown on screen so the mode difference is never hidden. */
  async kind(): Promise<Interpreted['interpreter']['kind']> {
    return (await this.status.questionModel()) ?? 'rules';
  }

  async interpret(input: InterpretInput): Promise<Interpreted> {
    const { reading, interpreter } = await this.read(input);
    const inherited = inheritFrom(input.message, reading, input.previous);
    return {
      // Reconciling and questions about bank rows are settled first: invoice filters do
      // not apply to them.
      reading:
        readReconciliation(input.message, inherited) ??
        readBankQuestion(input.message, inherited, input.previousBankSearch) ??
        applySearchRules(
          input.message,
          preferPaymentList(input.message, inherited, input.previous),
          input.previousSearch,
        ),
      interpreter,
    };
  }

  private async read(input: InterpretInput): Promise<Interpreted> {
    const model = await this.status.questionModel();
    if (!model) {
      return {
        reading: readWithRules(input.message, input.previous),
        interpreter: { kind: 'rules', notice: null },
      };
    }
    try {
      return {
        reading: await this.model.read(input),
        interpreter: { kind: model, notice: null },
      };
    } catch (error) {
      // Only a model that cannot be used is recoverable; a bug must not be hidden.
      if (!(error instanceof AiServiceError)) throw error;
      this.logger.warn(`Interpretation fell back to the rules: ${error.code}`);
      return {
        reading: readWithRules(input.message, input.previous),
        interpreter: { kind: 'rules', notice: MODEL_UNAVAILABLE_NOTICE },
      };
    }
  }
}
