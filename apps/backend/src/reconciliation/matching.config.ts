// Weights and thresholds of the matching engine (docs/16).
export const MATCHING = {
  weights: {
    reference: 40,
    invoiceNumber: 20,
    amount: 25,
    vendor: 10,
    date: 5,
  },
  /** An exact amount reaches PROBABLE with this score, or within the date tolerance. */
  probableMinScore: 60,
  /** Shorter references and invoice numbers occur in bank text by chance. */
  minIdentifierLength: 4,
  minVendorTokenLength: 3,
  /** Words too common in company names to identify one. */
  genericVendorWords: [
    'and',
    'the',
    'services',
    'service',
    'solutions',
    'supplies',
  ],
  maxSuggestions: 3,
  /** Payments considered when looking for several that add up to one debit. */
  maxCombinationPool: 12,
} as const;
