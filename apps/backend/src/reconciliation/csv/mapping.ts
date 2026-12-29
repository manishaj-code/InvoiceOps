// Which CSV column holds what. Suggested from the headers, confirmed by a person.
import { AppException } from '../../common/exceptions/app.exception';
import { DATE_FORMATS, DateFormat, parseBankDate } from './values';

export const SIGN_MEANINGS = [
  'negative_is_debit',
  'positive_is_debit',
] as const;
export type SignMeaning = (typeof SIGN_MEANINGS)[number];

export const COLUMN_FIELDS = [
  'date',
  'description',
  'reference',
  'externalTxnId',
  'debit',
  'credit',
  'amount',
  'currency',
] as const;
export type ColumnField = (typeof COLUMN_FIELDS)[number];

export type ColumnMapping = Partial<Record<ColumnField, string>> & {
  dateFormat: DateFormat;
  amountSignMeaning?: SignMeaning;
  /** Used when there is no currency column, or a cell in it is empty. */
  defaultCurrency?: string;
};

export type SuggestedMapping = Partial<Omit<ColumnMapping, 'dateFormat'>> & {
  dateFormat: DateFormat | null;
};

const SYNONYMS: Record<ColumnField, string[]> = {
  date: [
    'date',
    'txndate',
    'transactiondate',
    'postingdate',
    'posteddate',
    'valuedate',
  ],
  description: ['description', 'narration', 'particulars', 'details', 'memo'],
  reference: ['reference', 'ref', 'referenceno', 'refno', 'chequeno', 'utr'],
  externalTxnId: ['transactionid', 'txnid', 'bankreference', 'fitid'],
  debit: ['debit', 'withdrawal', 'withdrawalamt', 'moneyout', 'debitamount'],
  credit: ['credit', 'deposit', 'depositamt', 'moneyin', 'creditamount'],
  amount: ['amount', 'transactionamount'],
  currency: ['currency', 'ccy'],
};

const key = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, '');

export function columnsFor(
  headers: string[],
): Partial<Record<ColumnField, string>> {
  const found: Partial<Record<ColumnField, string>> = {};
  for (const field of COLUMN_FIELDS) {
    for (const synonym of SYNONYMS[field]) {
      const header = headers.find((candidate) => key(candidate) === synonym);
      if (header) {
        found[field] = header;
        break;
      }
    }
  }
  return found;
}

/** Only a format that reads every sample, and is the only one that does. */
export function detectDateFormat(samples: string[]): DateFormat | null {
  const values = samples.filter((sample) => sample.trim());
  if (!values.length) return null;
  const fitting = DATE_FORMATS.filter((format) =>
    values.every((value) => parseBankDate(value, format)),
  );
  return fitting.length === 1 ? fitting[0] : null;
}

const invalid = (message: string) =>
  new AppException('VALIDATION_FAILED', message);

/** Validates the mapping a client sent against the file's headers. */
export function parseColumnMapping(
  input: unknown,
  headers: string[],
): ColumnMapping {
  let value = input;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw invalid('columnMapping is not valid JSON');
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid('columnMapping is required');
  }
  const source = value as Record<string, unknown>;
  const mapping: ColumnMapping = {
    dateFormat: DATE_FORMATS.find((format) => format === source.dateFormat)!,
  };
  if (!mapping.dateFormat) {
    throw invalid(`dateFormat must be one of: ${DATE_FORMATS.join(', ')}`);
  }
  for (const field of COLUMN_FIELDS) {
    const header = source[field];
    if (header === undefined || header === null || header === '') continue;
    if (typeof header !== 'string' || !headers.includes(header)) {
      throw invalid(`The file has no column named for ${field}`);
    }
    mapping[field] = header;
  }
  if (!mapping.date) throw invalid('A date column is required');
  const split = Boolean(mapping.debit || mapping.credit);
  if (split === Boolean(mapping.amount)) {
    throw invalid('Map either an amount column or debit and credit columns');
  }
  if (mapping.amount) {
    const meaning = SIGN_MEANINGS.find(
      (option) => option === source.amountSignMeaning,
    );
    if (!meaning) {
      throw invalid(
        `amountSignMeaning must be one of: ${SIGN_MEANINGS.join(', ')}`,
      );
    }
    mapping.amountSignMeaning = meaning;
  }
  const currency = source.defaultCurrency;
  if (currency !== undefined && currency !== null && currency !== '') {
    if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
      throw invalid('defaultCurrency must be a three-letter code');
    }
    mapping.defaultCurrency = currency;
  }
  return mapping;
}
