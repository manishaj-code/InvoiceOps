// Minimal reproducible text PDF writer, and the Helvetica metrics needed to know
// where each printed string ends up on the page.

export const PAGE_WIDTH = 595;
export const PAGE_HEIGHT = 842;

/** [x, y, size, text] in points from the bottom-left corner. */
export type PdfText = [number, number, number, string];

export interface PdfOptions {
  /** Gray level 0 (black) to 1 (white), for a faded-scan look. */
  gray?: number;
}

// Standard AFM advance widths for ASCII 32-126, per 1000 units of font size.
const HELVETICA_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278,
  278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584,
  584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556,
  833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278,
  278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222,
  500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500,
  500, 334, 260, 334, 584,
];
const ASCENT = 0.718;
const DESCENT = 0.207;

export function textWidth(text: string, size: number): number {
  let units = 0;
  for (const char of text) {
    units += HELVETICA_WIDTHS[char.charCodeAt(0) - 32] ?? 556;
  }
  return (units * size) / 1000;
}

/** Page-relative box (0-1, top-left origin) of a string printed at x, y. */
export function textBox([x, y, size, text]: PdfText) {
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  return {
    Left: round(x / PAGE_WIDTH),
    Top: round((PAGE_HEIGHT - y - ASCENT * size) / PAGE_HEIGHT),
    Width: round(textWidth(text, size) / PAGE_WIDTH),
    Height: round(((ASCENT + DESCENT) * size) / PAGE_HEIGHT),
  };
}

export function pdf(pages: PdfText[][], options: PdfOptions = {}): Buffer {
  const escape = (value: string) => value.replace(/[\\()]/g, '\\$&');
  const gray = options.gray === undefined ? '' : `${options.gray} g\n`;
  // Objects 1 catalog, 2 page tree, 3 first page, 4 font, 5 first content, then
  // a page and a content object for every further page.
  const pageIds = pages.map((_, index) => (index === 0 ? 3 : 4 + index * 2));

  const page = (contentId: number) =>
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 4 0 R >> >> /Contents ${contentId} 0 R >>`;
  const contents = pages.map((texts) => {
    const content =
      gray +
      texts
        .map(
          ([x, y, size, text]) =>
            `BT /F1 ${size} Tf ${x} ${y} Td (${escape(text)}) Tj ET`,
        )
        .join('\n');
    return `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`;
  });

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    page(5),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    contents[0],
    ...contents
      .slice(1)
      .flatMap((content, index) => [page(pageIds[index + 1] + 1), content]),
  ];

  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(body);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(body);
  body +=
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}
