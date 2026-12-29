import type { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/exceptions/app.exception';
import type { AssistantResultsService } from '../assistant-results.service';
import type { AssistantResults } from '../assistant.types';
import { ChatService } from './chat.service';
import { readWithRules } from './interpreter/rule-interpreter';
import type { InterpreterService } from './interpreter/interpreter.service';
import type { Interpreted } from './interpreter/types';
import type { InvoiceCardsService } from './invoice-cards.service';

const USER = { organizationId: 'org', userId: 'u' } as unknown as AuthUser;
const IDS = ['11111111-1111-4111-8111-111111111111'];

const results = (allFinished: boolean): AssistantResults => ({
  allFinished,
  invoices: [
    {
      invoiceId: IDS[0],
      fileName: 'acme.pdf',
      displayStatus: 'NEEDS_REVIEW',
      finished: allFinished,
      error: null,
      invoiceNumber: 'INV-1',
      vendorName: 'Acme',
      currency: 'USD',
      totalAmount: '100.00',
      issues: [{}, {}],
    },
  ] as unknown as AssistantResults['invoices'],
  reconciliation: {
    available: false,
    message: 'Bank statement file missing',
    statement: null,
    debitCount: 0,
    unassignedDebitCount: 0,
    debits: [],
  },
});

function build(loaded: AssistantResults | Error = results(true)) {
  const load = jest.fn(() =>
    loaded instanceof Error ? Promise.reject(loaded) : Promise.resolve(loaded),
  );
  const interpret = jest.fn(
    ({ message }: { message: string }): Promise<Interpreted> =>
      Promise.resolve({
        reading: readWithRules(message),
        interpreter: { kind: 'rules', notice: null },
      }),
  );
  const service = new ChatService(
    { interpret } as unknown as InterpreterService,
    { load } as unknown as AssistantResultsService,
    {} as unknown as InvoiceCardsService,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, load, interpret };
}

const ask = (
  service: ChatService,
  message: string,
  context?: { invoiceIds?: string[]; statementId?: string },
) => service.reply(USER, { message, context });

describe('ChatService', () => {
  it('explains a term without reading any record', async () => {
    const { service, load } = build();
    const reply = await ask(
      service,
      'Explain the difference between paid and reconciled',
    );
    expect(reply.intent).toBe('explain_term');
    expect(reply.cards[0]).toMatchObject({
      type: 'definition',
      term: 'paid_vs_reconciled',
    });
    expect(load).not.toHaveBeenCalled();
  });

  it('reports the status of the current upload from real results', async () => {
    const { service, load } = build(results(false));
    const reply = await ask(service, 'What is the status of my files?', {
      invoiceIds: IDS,
    });
    expect(load).toHaveBeenCalledWith(USER, IDS, undefined);
    expect(reply.cards[0]).toMatchObject({
      type: 'upload_status',
      scope: 'current_upload',
      allFinished: false,
      invoices: [
        { fileName: 'acme.pdf', issueCount: 2, totalAmount: '100.00' },
      ],
      reconciliation: { available: false },
    });
  });

  it('says nothing has been uploaded instead of inventing a status', async () => {
    const { service, load } = build();
    const reply = await ask(service, 'What is the status of my files?');
    expect(reply.cards).toEqual([
      expect.objectContaining({ type: 'text', tone: 'info' }),
    ]);
    expect(load).not.toHaveBeenCalled();
  });

  it('offers the download only once extraction has finished', async () => {
    const done = await ask(build(results(true)).service, 'download the excel', {
      invoiceIds: IDS,
    });
    const running = await ask(
      build(results(false)).service,
      'download the excel',
      {
        invoiceIds: IDS,
      },
    );
    expect(done.cards[0]).toMatchObject({ type: 'download', ready: true });
    expect(running.cards[0]).toMatchObject({ type: 'download', ready: false });
  });

  it('answers a question it does not understand with the list of what it can do', async () => {
    const reply = await ask(build().service, 'Delete invoice INV-1 now');
    expect(reply.intent).toBeNull();
    expect(reply.cards.map((card) => card.type)).toEqual(['text', 'help']);
  });

  it('shows a clarification card when the question needs one', async () => {
    const reply = await ask(build().service, 'explain something');
    expect(reply.cards[0]).toMatchObject({ type: 'clarification' });
  });

  it('puts the interpreter notice first when the model was not used', async () => {
    const { service, interpret } = build();
    interpret.mockResolvedValueOnce({
      reading: readWithRules('help'),
      interpreter: { kind: 'rules', notice: 'The model could not be reached.' },
    });
    const reply = await ask(service, 'help');
    expect(reply.cards[0]).toEqual({
      type: 'text',
      text: 'The model could not be reached.',
      tone: 'warning',
    });
    expect(reply.cards[1]).toMatchObject({ type: 'help' });
  });

  it('describes the scope to the interpreter in counts, never in names', async () => {
    const { service, interpret } = build();
    await ask(service, 'help', { invoiceIds: IDS, statementId: IDS[0] });
    expect(interpret).toHaveBeenCalledWith(
      expect.objectContaining({
        entities: [
          '1 invoice in the current upload',
          'a bank statement in the current upload',
        ],
      }),
    );
  });

  it('lets an unknown or foreign id fail with the existing not-found error', async () => {
    const missing = new AppException('NOT_FOUND', 'Invoice not found');
    const { service } = build(missing);
    await expect(
      ask(service, 'what is the status of my files', { invoiceIds: IDS }),
    ).rejects.toBe(missing);
  });
});
