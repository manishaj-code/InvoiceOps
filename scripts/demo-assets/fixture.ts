// Synthetic `GetExpenseAnalysis`-shaped responses describing a generated demo
// PDF. Geometry comes from the layout; confidence scores are made up for the
// demo, and the AI service labels everything built from them as DEMO.
import { createHash } from 'node:crypto';
import { PageLayout } from './layout';
import { PdfText, textBox } from './pdf';

export interface FixtureOptions {
  currency: string;
  /** Confidence per summary type, to stage low-confidence fields. */
  confidence?: Record<string, number>;
}

const DEFAULT_CONFIDENCE = 99.1;

function detection(text: PdfText, confidence: number) {
  const box = textBox(text);
  const { Left: x, Top: y, Width: w, Height: h } = box;
  const corners = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  return {
    Text: text[3],
    Confidence: confidence,
    Geometry: {
      BoundingBox: box,
      Polygon: corners.map(([X, Y]) => ({
        X: Math.round(X * 1e6) / 1e6,
        Y: Math.round(Y * 1e6) / 1e6,
      })),
    },
  };
}

/** One response per page, chained with NextToken like a real multi-page job. */
export function fixture(
  name: string,
  document: Buffer,
  pages: PageLayout[],
  options: FixtureOptions,
) {
  const responses = pages.map((page, index) => ({
    DocumentMetadata: { Pages: pages.length },
    JobStatus: 'SUCCEEDED',
    ...(index < pages.length - 1 ? { NextToken: `page-${index + 2}` } : {}),
    ExpenseDocuments: [
      {
        ExpenseIndex: index + 1,
        SummaryFields: page.summary.map((mark) => {
          const confidence =
            options.confidence?.[mark.type] ?? DEFAULT_CONFIDENCE;
          return {
            Type: { Text: mark.type, Confidence: confidence },
            ...(mark.label
              ? { LabelDetection: detection(mark.label, confidence) }
              : {}),
            ValueDetection: detection(mark.value, confidence),
            PageNumber: index + 1,
            ...(mark.money ? { Currency: { Code: options.currency } } : {}),
          };
        }),
        LineItemGroups: page.rows.length
          ? [
              {
                LineItemGroupIndex: 1,
                LineItems: page.rows.map((row) => ({
                  LineItemExpenseFields: row.map((cell) => ({
                    Type: { Text: cell.type },
                    ValueDetection: detection(cell.value, DEFAULT_CONFIDENCE),
                    PageNumber: index + 1,
                  })),
                })),
              },
            ]
          : [],
      },
    ],
  }));

  return {
    name,
    note: 'Synthetic demo fixture, not Textract output',
    sha256: createHash('sha256').update(document).digest('hex'),
    responses,
  };
}
