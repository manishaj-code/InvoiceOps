import fixture from '../../../test/fixtures/demo-gst.json';
import { expenseResultSchema, ExpenseResult } from '../contracts';
import { BuildContext, buildFields } from './field-builder';
import { buildLines } from './line-builder';
import { storedNormalizationSchema } from './normalization.schema';

const context: BuildContext = {
  locale: 'en-IN',
  dateOrder: 'DMY',
  confidenceLow: 70,
};

type Field = ExpenseResult['fields'][number];
const provider = (over: Partial<Field>): Field => ({
  ref: 'r1',
  fieldKey: 'amount.total',
  label: 'Total',
  rawText: '100.00',
  type: 'TOTAL',
  page: 1,
  bbox: { left: 0.5, top: 0.5, width: 0.1, height: 0.02 },
  polygon: null,
  confidence: 95,
  currency: null,
  ...over,
});
const resultWith = (fields: Field[]): ExpenseResult => ({
  providerMode: 'DEMO',
  pageCount: 1,
  fields,
  lineItems: [],
  warnings: [],
  rawPages: [],
});
const model = (fields: object[]) => storedNormalizationSchema.parse({ fields });
const one = (fields: Field[], normalized: object[] = []) =>
  buildFields(resultWith(fields), model(normalized), context)[0];

describe('field builder', () => {
  it('builds fields and lines from a demo adapter result', () => {
    const result = expenseResultSchema.parse(fixture.result);
    const normalization = storedNormalizationSchema.parse(
      fixture.normalization,
    );
    const fields = buildFields(result, normalization, context);
    const byKey = new Map(fields.map((f) => [f.fieldKey, f]));

    expect(byKey.get('amount.total')).toMatchObject({
      group: 'Financial',
      rawText: '59472.00',
      currentValue: '59472.00',
      source: 'TEXTRACT',
      reviewRequired: false,
    });
    expect(byKey.get('tax.cgst.rate')?.currentValue).toBe('9');
    // Absent from the document: no row at all, so never a zero.
    expect(byKey.has('amount.discount')).toBe(false);
    const [line] = buildLines(result, normalization, context);
    expect(line).toMatchObject({
      lineNo: 1,
      description: 'Data migration services',
      quantity: '12',
      unitPrice: '4200.00',
      lineTotal: '50400.00',
    });
    expect(line.bbox).not.toBeNull();
  });

  it('prefers a grounded model value, unless the model flagged it', () => {
    const date = provider({ fieldKey: 'invoice.date', rawText: '03/04/2026' });
    const entry = {
      fieldKey: 'invoice.date',
      normalizedValue: '2026-03-04',
      sourceRefs: ['r1'],
    };
    expect(one([date], [entry])).toMatchObject({
      extractedValue: '2026-04-03',
      currentValue: '2026-03-04',
      source: 'BEDROCK',
      reviewRequired: false,
    });
    expect(one([date], [{ ...entry, reviewRequired: true }])).toMatchObject({
      normalizedValue: '2026-03-04',
      currentValue: '2026-04-03',
      source: 'TEXTRACT',
      reviewRequired: true,
    });
  });

  it('ignores a model value of the wrong type', () => {
    const entry = {
      fieldKey: 'amount.total',
      normalizedValue: 'one hundred',
      sourceRefs: ['r1'],
    };
    expect(one([provider({})], [entry]).currentValue).toBe('100.00');
  });

  it('keeps an unreadable value empty and asks for review', () => {
    expect(one([provider({ rawText: 'see attachment' })])).toMatchObject({
      rawText: 'see attachment',
      currentValue: null,
      reviewRequired: true,
    });
  });

  it('takes the most confident candidate and keeps the others', () => {
    const field = one([
      provider({ confidence: 60, rawText: '90.00' }),
      provider({ ref: 'r2', confidence: 99 }),
    ]);
    expect(field).toMatchObject({
      currentValue: '100.00',
      confidence: 99,
      reviewRequired: true,
    });
    expect(field.evidence.candidates).toEqual([
      { ref: 'r1', rawText: '90.00', confidence: 60 },
    ]);
  });

  it('asks for review below the organization confidence threshold', () => {
    expect(one([provider({ confidence: 69.9 })]).reviewRequired).toBe(true);
    expect(one([provider({ confidence: null })]).reviewRequired).toBe(false);
  });

  it('unions the boxes of a multi-source value and drops its confidence', () => {
    const parts = [
      provider({ ref: 'a', fieldKey: null, rawText: '12 Sample Road' }),
      provider({
        ref: 'b',
        fieldKey: null,
        rawText: 'Pune 411000',
        bbox: { left: 0.5, top: 0.6, width: 0.2, height: 0.02 },
      }),
    ];
    const field = one(parts, [
      {
        fieldKey: 'vendor.address',
        normalizedValue: '12 Sample Road, Pune 411000',
        sourceRefs: ['a', 'b'],
      },
    ]);
    expect(field).toMatchObject({
      source: 'BEDROCK',
      confidence: null,
      evidence: { refs: ['a', 'b'], derived: 'union' },
    });
    expect(field.bbox!.width).toBeCloseTo(0.2);
    expect(field.bbox!.height).toBeCloseTo(0.12);
  });

  it('derives the currency from amount codes only when they agree', () => {
    const agreeing = resultWith([provider({ currency: 'INR' })]);
    const derived = buildFields(agreeing, null, context).find(
      (f) => f.fieldKey === 'invoice.currency',
    );
    expect(derived).toMatchObject({
      currentValue: 'INR',
      bbox: null,
      confidence: null,
      reviewRequired: true,
    });
    const mixed = resultWith([
      provider({ currency: 'INR' }),
      provider({ ref: 'r2', fieldKey: 'amount.subtotal', currency: 'USD' }),
    ]);
    expect(
      buildFields(mixed, null, context).map((f) => f.fieldKey),
    ).not.toContain('invoice.currency');
  });
});

describe('source label of provider-read values', () => {
  const withMode = (
    providerMode: ExpenseResult['providerMode'],
    fields: Field[],
  ): ExpenseResult => ({ ...resultWith(fields), providerMode });
  const build = (
    mode: ExpenseResult['providerMode'],
    normalized: object[] = [],
  ) => buildFields(withMode(mode, [provider({})]), model(normalized), context);

  it.each([
    ['LIVE', 'TEXTRACT'],
    ['DEMO', 'TEXTRACT'],
    ['LOCAL', 'LOCAL_OCR'],
  ] as const)('%s extraction labels its fields %s', (mode, source) => {
    expect(build(mode)[0].source).toBe(source);
  });

  it('never labels a local result as Textract, derived currency included', () => {
    const coded = provider({ ref: 'c1', currency: 'USD' });
    const fields = buildFields(withMode('LOCAL', [coded]), model([]), context);
    expect(fields.length).toBeGreaterThan(1);
    expect(fields.map((f) => f.source)).not.toContain('TEXTRACT');
  });

  it('still credits the model when its grounded value replaces the reading', () => {
    const entry = {
      fieldKey: 'amount.total',
      normalizedValue: '100.50',
      sourceRefs: ['r1'],
    };
    expect(build('LOCAL', [entry])[0].source).toBe('BEDROCK');
  });

  it('labels local line items LOCAL_OCR', () => {
    const result: ExpenseResult = {
      ...withMode('LOCAL', []),
      lineItems: [
        {
          lineNo: 1,
          cells: [
            {
              ref: 'l1',
              type: 'ITEM',
              rawText: 'Widget',
              page: 1,
              bbox: null,
              confidence: null,
            },
          ],
        },
      ],
    };
    const [line] = buildLines(result, model([]), context);
    expect(line.source).toBe('LOCAL_OCR');
  });
});

describe('origin of provider-read values', () => {
  it('records that exact PDF text came from the text layer', () => {
    const field = one([provider({ origin: 'TEXT_LAYER' })]);
    expect(field.evidence.origin).toBe('TEXT_LAYER');
  });

  it('records nothing for results that carry no origin (AWS)', () => {
    expect('origin' in one([provider({})]).evidence).toBe(false);
    expect('origin' in one([provider({ origin: null })]).evidence).toBe(false);
  });

  it('records no origin when the cited sources do not share one', () => {
    const fields = [
      provider({ ref: 'r1', origin: 'TEXT_LAYER' }),
      provider({ ref: 'r2', origin: 'OCR' }),
    ];
    const entry = {
      fieldKey: 'amount.total',
      normalizedValue: '100.00',
      sourceRefs: ['r1', 'r2'],
    };
    const [built] = buildFields(resultWith(fields), model([entry]), context);
    expect('origin' in built.evidence).toBe(false);
  });
});

describe('review of OCR-recognised values', () => {
  it('always asks for a check of a recognised amount, however confident', () => {
    const field = one([provider({ origin: 'OCR', confidence: 99 })]);
    expect(field.reviewRequired).toBe(true);
  });

  it('does the same for dates and identifiers', () => {
    const date = one([
      provider({
        fieldKey: 'invoice.date',
        rawText: '2027-03-04',
        origin: 'OCR',
        confidence: 99,
      }),
    ]);
    const number = one([
      provider({
        fieldKey: 'invoice.number',
        rawText: 'INV-5521',
        origin: 'OCR',
        confidence: 99,
      }),
    ]);
    expect([date.reviewRequired, number.reviewRequired]).toEqual([true, true]);
  });

  it('leaves a confidently read name to the confidence threshold', () => {
    const name = (confidence: number) =>
      one([
        provider({
          fieldKey: 'vendor.name',
          rawText: 'Acme Ltd',
          origin: 'OCR',
          confidence,
        }),
      ]);
    expect(name(92).reviewRequired).toBe(false);
    expect(name(60).reviewRequired).toBe(true);
  });

  it('does not ask about exact text from a PDF text layer or an AWS reading', () => {
    expect(
      one([provider({ origin: 'TEXT_LAYER', confidence: null })])
        .reviewRequired,
    ).toBe(false);
    expect(one([provider({ confidence: 99 })]).reviewRequired).toBe(false);
  });
});

describe('line items read by the local pipeline', () => {
  type Cell = ExpenseResult['lineItems'][number]['cells'][number];
  const cell = (
    type: string,
    rawText: string,
    over: Partial<Cell> = {},
  ): Cell => ({
    ref: `c-${type}`,
    type,
    rawText,
    page: 1,
    bbox: { left: 0.1, top: 0.4, width: 0.1, height: 0.02 },
    confidence: null,
    ...over,
  });
  const lines = (cells: Cell[], providerMode: 'LOCAL' | 'LIVE' = 'LOCAL') =>
    buildLines(
      {
        ...resultWith([]),
        providerMode,
        lineItems: [{ lineNo: 1, cells }],
      },
      model([]),
      context,
    );

  it('reads the extra column types without a model step', () => {
    const [line] = lines([
      cell('ITEM', 'Widget A'),
      cell('QUANTITY', '3'),
      cell('UNIT', 'Nos'),
      cell('UNIT_PRICE', '100.00'),
      cell('DISCOUNT', '5.00'),
      cell('TAX_RATE', '18%'),
      cell('TAX_AMOUNT', '53.10'),
      cell('PRICE', '348.10'),
    ]);
    expect(line).toMatchObject({
      description: 'Widget A',
      quantity: '3',
      unit: 'Nos',
      unitPrice: '100.00',
      discount: '5.00',
      taxRate: '18',
      taxAmount: '53.10',
      lineTotal: '348.10',
      source: 'LOCAL_OCR',
      reviewRequired: false,
    });
  });

  it('always checks an OCR-read number, however confident the engine was', () => {
    const [line] = lines([
      cell('ITEM', 'Widget', { origin: 'OCR', confidence: 98 }),
      cell('PRICE', '500.00', { origin: 'OCR', confidence: 98 }),
    ]);
    expect(line.reviewRequired).toBe(true);
  });

  it('does not distrust an OCR-read description alone', () => {
    const [line] = lines([
      cell('ITEM', 'Widget', { origin: 'OCR', confidence: 98 }),
      cell('PRICE', '500.00', { origin: 'TEXT_LAYER' }),
    ]);
    expect(line.reviewRequired).toBe(false);
  });

  it('leaves AWS line items as they were', () => {
    const [line] = lines(
      [
        cell('ITEM', 'Widget', { confidence: 99 }),
        cell('PRICE', '5.00', { confidence: 99 }),
      ],
      'LIVE',
    );
    expect(line).toMatchObject({ source: 'TEXTRACT', reviewRequired: false });
  });
});
