// Source locations are copied from the provider; the only derived shape is the
// union of boxes on one page (docs/18).
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Located {
  page: number;
  bbox: Box | null;
}

/** Union of the boxes on the first located page, or null when none is located. */
export function unionOnFirstPage(
  parts: Located[],
): { page: number; bbox: Box; derived: boolean } | null {
  const located = parts.filter((part): part is { page: number; bbox: Box } =>
    Boolean(part.bbox),
  );
  if (located.length === 0) return null;
  const { page } = located[0];
  const boxes = located.filter((p) => p.page === page).map((p) => p.bbox);
  if (boxes.length === 1) return { page, bbox: boxes[0], derived: false };

  const left = Math.min(...boxes.map((b) => b.left));
  const top = Math.min(...boxes.map((b) => b.top));
  const right = Math.max(...boxes.map((b) => b.left + b.width));
  const bottom = Math.max(...boxes.map((b) => b.top + b.height));
  return {
    page,
    bbox: { left, top, width: right - left, height: bottom - top },
    derived: true,
  };
}
