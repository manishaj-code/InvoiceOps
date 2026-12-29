import { assertApprovable, GateSnapshot } from './approval-gate';

const ready: GateSnapshot = {
  processingStatus: 'SUCCEEDED',
  reviewStatus: 'REVIEWED',
  validationStatus: 'VALID',
  duplicates: [],
  missingFields: [],
};

const codeOf = (extra: Partial<GateSnapshot>): string | null => {
  try {
    assertApprovable({ ...ready, ...extra });
    return null;
  } catch (error) {
    return (error as { code: string }).code;
  }
};

describe('approval gate', () => {
  it('lets a reviewed, valid invoice through', () => {
    expect(codeOf({})).toBeNull();
    expect(codeOf({ validationStatus: 'WARNING' })).toBeNull();
    expect(
      codeOf({ duplicates: [{ kind: 'POTENTIAL', decision: 'PENDING' }] }),
    ).toBeNull();
    expect(
      codeOf({
        duplicates: [{ kind: 'EXACT_INVOICE', decision: 'DISMISSED' }],
      }),
    ).toBeNull();
  });

  it.each<[Partial<GateSnapshot>, string]>([
    [{ processingStatus: 'PROCESSING' }, 'INVALID_STATE_TRANSITION'],
    [{ reviewStatus: 'NEEDS_REVIEW' }, 'INVALID_STATE_TRANSITION'],
    [{ validationStatus: 'INVALID' }, 'VALIDATION_BLOCKS_APPROVAL'],
    [{ validationStatus: null }, 'VALIDATION_BLOCKS_APPROVAL'],
    [{ missingFields: ['invoice.number'] }, 'VALIDATION_BLOCKS_APPROVAL'],
    [
      { duplicates: [{ kind: 'EXACT_DOCUMENT', decision: 'PENDING' }] },
      'DUPLICATE_BLOCKS_APPROVAL',
    ],
    [
      {
        duplicates: [{ kind: 'POTENTIAL', decision: 'CONFIRMED_DUPLICATE' }],
      },
      'DUPLICATE_BLOCKS_APPROVAL',
    ],
  ])('blocks %j with %s', (extra, code) => {
    expect(codeOf(extra)).toBe(code);
  });
});
