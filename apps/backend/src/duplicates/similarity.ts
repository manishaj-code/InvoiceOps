// Text similarity between 0 and 1, used only to rank possible duplicates.

export function levenshteinRatio(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const substitution = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min(substitution, previous[j] + 1, current[j - 1] + 1);
    }
    previous = current;
  }
  return 1 - previous[b.length] / longest;
}

/** Share of common members: twice the overlap over both sizes. */
function dice(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  const shared = [...a].filter((item) => b.has(item)).length;
  return (2 * shared) / (a.size + b.size);
}

function trigrams(value: string): Set<string> {
  const padded = ` ${value} `;
  const grams = new Set<string>();
  for (let i = 0; i + 3 <= padded.length; i += 1) {
    grams.add(padded.slice(i, i + 3));
  }
  return grams;
}

/** Names already normalised: the better of word overlap and trigram overlap. */
export function nameSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  return Math.max(
    dice(new Set(a.split(' ')), new Set(b.split(' '))),
    dice(trigrams(a), trigrams(b)),
  );
}
