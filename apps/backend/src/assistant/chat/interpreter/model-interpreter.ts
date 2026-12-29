// Reads a question with a language model (Bedrock or Groq). The model only chooses one of the
// offered intents; this class checks the choice again and hands over nothing else. It is sent
// the question, a few recent turns and short scope labels, never document text or amounts.
import { Injectable } from '@nestjs/common';
import { isKpiIntent } from '../../kpi/kpi.types';
import { AiClient } from '../../../extraction/ai-client';
import { intentSpecs, isOffered, parseIntent } from '../intents';
import { TERM_CHOICES } from './rule-interpreter';
import type { InterpretInput, Reading } from './types';
import type { KpiQuery } from '../../kpi/kpi.types';

const previousLabel = ({ intent, period, vendor, scope }: KpiQuery) =>
  `previous question was ${intent}` +
  (period ? `, period ${period}` : '') +
  (vendor ? `, vendor ${vendor}` : '') +
  (scope ? `, scope ${scope}` : '');

@Injectable()
export class ModelInterpreter {
  constructor(private readonly ai: AiClient) {}

  /** Throws AiServiceError when the model cannot be reached or answers unusably. */
  async read(input: InterpretInput): Promise<Reading> {
    const { interpretation } = await this.ai.interpret({
      question: input.message,
      history: input.history,
      entities: input.previous
        ? [...input.entities, previousLabel(input.previous)]
        : input.entities,
      intents: intentSpecs().map((intent) => ({
        name: intent.name,
        description: intent.description,
        params: intent.params,
      })),
    });

    const { intent, params, clarification } = interpretation;
    if (intent && isOffered(intent)) {
      const parsed = parseIntent(intent, params);
      if (parsed) return { kind: 'intent', intent: parsed };
      // An offered intent with a parameter that does not fit: ask rather than guess.
      if (isKpiIntent(intent)) {
        return {
          kind: 'clarify',
          question:
            'Which period or vendor do you mean? For example: last month, this year or a vendor name.',
          choices: [],
        };
      }
      if (intent !== 'explain_term') {
        return {
          kind: 'clarify',
          question: 'Which invoice do you mean?',
          choices: [],
        };
      }
      return {
        kind: 'clarify',
        question: 'Which term should I explain?',
        choices: TERM_CHOICES.map((choice) => choice.question),
      };
    }
    if (!intent && clarification) {
      return { kind: 'clarify', question: clarification, choices: [] };
    }
    return { kind: 'unsupported' };
  }
}
