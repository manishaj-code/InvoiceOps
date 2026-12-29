import { matchParty, Party } from './party-match';

const parties: Party[] = [
  {
    id: 'saffron',
    name: 'Saffron Tech Solutions Pvt Ltd',
    normalizedName: 'saffron tech solutions',
    gstin: '29AAAAA0000A1ZY',
  },
  {
    id: 'summit',
    name: 'Summit Office Supplies LLC',
    normalizedName: 'summit office supplies',
    gstin: null,
  },
];

describe('matchParty', () => {
  it('links an exact tax id or an exact normalised name', () => {
    expect(
      matchParty(parties, 'Another name', '29aaaaa0000a1zy').linkedId,
    ).toBe('saffron');
    expect(matchParty(parties, 'SUMMIT OFFICE SUPPLIES', null).linkedId).toBe(
      'summit',
    );
  });

  it('only suggests a similar name or a conflicting tax id', () => {
    for (const [name, gstin] of [
      ['Summit Office Suplies', null],
      ['Saffron Tech Solutions', '27BBBBB1111B1ZN'],
    ]) {
      const match = matchParty(parties, name, gstin);
      expect(match.linkedId).toBeNull();
      expect(match.suggestions).toHaveLength(1);
    }
  });

  it('finds nothing for an unrelated or missing name', () => {
    expect(matchParty(parties, 'Cedar Logistics', null)).toEqual({
      linkedId: null,
      suggestions: [],
    });
    expect(matchParty(parties, null, null).linkedId).toBeNull();
  });
});
