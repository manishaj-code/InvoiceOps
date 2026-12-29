import type { AiClient } from '../../../extraction/ai-client';
import { ModelInterpreter } from './model-interpreter';

const answer = (
  intent: string | null,
  params: Record<string, string> = {},
  clarification: string | null = null,
) => ({
  providerMode: 'LIVE' as const,
  interpretation: { intent, params, clarification, meta: { modelId: 'm' } },
});

function build(reply: ReturnType<typeof answer>) {
  const interpret = jest.fn().mockResolvedValue(reply);
  const reader = new ModelInterpreter({ interpret } as unknown as AiClient);
  return { reader, interpret };
}

const INPUT = {
  message: 'how is match rate worked out',
  history: [{ role: 'user' as const, text: 'hi' }],
  entities: ['2 invoices in the current upload'],
};

describe('ModelInterpreter', () => {
  it('sends the question, turns, scope labels and the offered intents only', async () => {
    const { reader, interpret } = build(answer('show_help'));
    await reader.read(INPUT);
    const [[sent]] = interpret.mock.calls as [[Record<string, unknown>]];
    expect(Object.keys(sent).sort()).toEqual([
      'entities',
      'history',
      'intents',
      'question',
    ]);
    expect(sent.question).toBe(INPUT.message);
    expect(
      (sent.intents as { name: string }[]).map((intent) => intent.name),
    ).toEqual([
      'show_help',
      'explain_term',
      'show_upload_status',
      'download_excel',
      'show_invoices',
      'invoice_detail',
      'find_invoices',
      'explain_review',
      'show_duplicates',
      'submit_invoice',
      'approve_invoice',
      'show_reconciliation',
      'reconcile_transaction',
      'unmatch_transaction',
      'find_transactions',
      'transaction_detail',
      'same_reference',
      'reconciliation_history',
      'kpi_match_rate',
      'kpi_overdue',
      'kpi_outstanding',
      'kpi_top_vendors',
      'kpi_invoice_totals',
      'kpi_paid',
      'kpi_pending_reconciliation',
      'kpi_expenses_by_vendor',
      'kpi_monthly_invoices',
      'kpi_monthly_payments',
      'kpi_compare',
    ]);
  });

  it('accepts an offered intent with fitting parameters', async () => {
    const { reader } = build(answer('explain_term', { term: 'match_rate' }));
    expect(await reader.read(INPUT)).toEqual({
      kind: 'intent',
      intent: { name: 'explain_term', params: { term: 'match_rate' } },
    });
  });

  it('never runs an intent that was not offered', async () => {
    const { reader } = build(answer('record_payment', { amount: '5' }));
    expect(await reader.read(INPUT)).toEqual({ kind: 'unsupported' });
  });

  it('asks rather than guesses when the parameters do not fit', async () => {
    const { reader } = build(answer('explain_term', { term: 'tax' }));
    expect(await reader.read(INPUT)).toMatchObject({ kind: 'clarify' });
  });

  it("passes the model's clarifying question on when no intent fits", async () => {
    const { reader } = build(answer(null, {}, 'Which invoice do you mean?'));
    expect(await reader.read(INPUT)).toEqual({
      kind: 'clarify',
      question: 'Which invoice do you mean?',
      choices: [],
    });
  });

  it('is unsupported when the model gives neither an intent nor a question', async () => {
    const { reader } = build(answer(null));
    expect(await reader.read(INPUT)).toEqual({ kind: 'unsupported' });
  });
});
