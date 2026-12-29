import { expenseResultSchema, aiHealthSchema } from './contracts';
import { operationFor } from './extraction-store.service';

const base = {
  pageCount: 1,
  fields: [],
  lineItems: [],
  warnings: [],
  rawPages: [],
};

describe('AI service contract: local provider mode', () => {
  it('accepts LOCAL results and keeps rejecting unknown modes', () => {
    expect(
      expenseResultSchema.parse({ ...base, providerMode: 'LOCAL' })
        .providerMode,
    ).toBe('LOCAL');
    expect(
      expenseResultSchema.safeParse({ ...base, providerMode: 'local' }).success,
    ).toBe(false);
    expect(
      expenseResultSchema.safeParse({ ...base, providerMode: 'LAN' }).success,
    ).toBe(false);
  });

  it('accepts the three health modes of the AI service', () => {
    for (const mode of ['live', 'demo', 'local']) {
      expect(aiHealthSchema.safeParse({ mode }).success).toBe(true);
    }
    expect(aiHealthSchema.safeParse({ mode: 'aws' }).success).toBe(false);
  });

  it('records the provider operation of each mode', () => {
    expect(operationFor('LIVE')).toBe('StartExpenseAnalysis');
    expect(operationFor('DEMO')).toBe('DEMO_FIXTURE');
    expect(operationFor('LOCAL')).toBe('LOCAL_EXTRACT');
  });
});
