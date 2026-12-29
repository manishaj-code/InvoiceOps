// Suggests which stored vendor or customer a document names (docs/14). Only an
// exact identifier or name links; a similar one is offered for review.
import { normalizeName } from '../../common/normalize/identifiers';

export interface Party {
  id: string;
  name: string;
  normalizedName: string;
  gstin: string | null;
}

export interface PartyMatch {
  linkedId: string | null;
  suggestions: { id: string; name: string }[];
}

const MAX_TYPOS = 2;
const MIN_FUZZY_LENGTH = 5;
const MAX_SUGGESTIONS = 3;

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + change);
    }
    row = next;
  }
  return row[b.length];
}

function similar(a: string, b: string): boolean {
  if (Math.min(a.length, b.length) < MIN_FUZZY_LENGTH) return false;
  return (
    ` ${a} `.includes(` ${b} `) ||
    ` ${b} `.includes(` ${a} `) ||
    editDistance(a, b) <= MAX_TYPOS
  );
}

export function matchParty(
  parties: Party[],
  name: string | null,
  gstin: string | null,
): PartyMatch {
  const taxId = gstin?.replace(/\s/g, '').toUpperCase() ?? null;
  const byTaxId = taxId
    ? parties.find((p) => p.gstin?.toUpperCase() === taxId)
    : undefined;
  if (byTaxId) return { linkedId: byTaxId.id, suggestions: [] };

  const key = name ? normalizeName(name) : '';
  if (!key) return { linkedId: null, suggestions: [] };
  const sameName = parties.filter((p) => p.normalizedName === key);
  // Two different tax ids under one name are two parties, not one.
  const conflicting = (p: Party) =>
    Boolean(taxId && p.gstin && p.gstin.toUpperCase() !== taxId);
  if (sameName.length === 1 && !conflicting(sameName[0])) {
    return { linkedId: sameName[0].id, suggestions: [] };
  }
  const suggestions = (
    sameName.length
      ? sameName
      : parties.filter((p) => similar(key, p.normalizedName))
  )
    .slice(0, MAX_SUGGESTIONS)
    .map(({ id, name: label }) => ({ id, name: label }));
  return { linkedId: null, suggestions };
}
