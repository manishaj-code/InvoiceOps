import { evidenceOrigin } from './validation-input';

describe('evidenceOrigin', () => {
  it('reads the origin recorded with a field', () => {
    expect(evidenceOrigin({ refs: ['r1'], origin: 'TEXT_LAYER' })).toBe(
      'TEXT_LAYER',
    );
    expect(evidenceOrigin({ origin: 'OCR' })).toBe('OCR');
  });

  it.each([null, 'text', 7, [], {}, { origin: 3 }, { refs: ['r1'] }])(
    'finds nothing in %j',
    (evidence) => {
      expect(evidenceOrigin(evidence)).toBeNull();
    },
  );
});
