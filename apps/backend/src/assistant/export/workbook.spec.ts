// One bank debit can settle several invoices; the workbook names all of them.
import ExcelJS from 'exceljs';
import type { AssistantInvoice, AssistantResults } from '../assistant.types';
import { buildAssistantWorkbook } from './workbook';

const matched = (invoiceId: string): AssistantInvoice =>
  ({
    invoiceId,
    invoiceNumber: invoiceId.toUpperCase(),
    fileName: `${invoiceId}.pdf`,
    currency: 'USD',
    totalAmount: '50.00',
    fields: [],
    lines: [],
    issues: [],
    proposal: {
      matchClass: 'EXACT_MATCH',
      bankTransactionId: 't1',
      score: 100,
      ambiguous: false,
      note: '',
      reasons: [],
      confirmed: true,
    },
  }) as unknown as AssistantInvoice;

describe('the Bank debits sheet', () => {
  it('names every invoice a debit is matched to', async () => {
    const results: AssistantResults = {
      allFinished: true,
      invoices: [matched('inv-1'), matched('inv-2')],
      reconciliation: {
        available: true,
        message: null,
        statement: {
          id: 's1',
          fileName: 's.csv',
          importedRows: 1,
          skippedRows: 0,
        },
        debitCount: 0,
        unassignedDebitCount: 0,
        debits: [
          {
            id: 't1',
            date: '2026-12-05',
            description: 'Combined',
            reference: 'R1',
            amount: '100.00',
            currency: 'USD',
            reconState: 'MATCHED',
            proposedInvoiceId: 'inv-2',
          },
        ],
      },
    };

    const workbook = new ExcelJS.Workbook();
    const content = await buildAssistantWorkbook(results, new Date(0));
    await workbook.xlsx.load(content.buffer as ArrayBuffer);
    const row = workbook.getWorksheet('Bank debits')!.getRow(2);

    expect(row.getCell(7).value).toBe('INV-1, INV-2');
  });
});
