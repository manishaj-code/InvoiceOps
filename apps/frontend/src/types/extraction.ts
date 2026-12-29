/** Shapes of `GET /invoices/:id/extraction` (docs/09). */
import type { BoundingBox } from '@/components/document-viewer/bbox';
import type { FieldSource, NormalizeState, ProviderMode } from './enums';

export interface Correction {
  id: string;
  previousValue: string | null;
  newValue: string | null;
  reason: string | null;
  userName: string | null;
  createdAt: string;
}

export interface ExtractedField {
  id: string;
  fieldKey: string;
  group: string;
  rawText: string | null;
  extractedValue: string | null;
  normalizedValue: string | null;
  currentValue: string | null;
  source: FieldSource;
  /** Provider score 0–100; null when the provider gave none. */
  confidence: number | null;
  page: number | null;
  bbox: BoundingBox | null;
  evidence: {
    candidates?: { ref: string; rawText: string; confidence: number | null }[];
    note?: string;
    /** Local pipeline only: exact PDF text, or text recognised by OCR. */
    origin?: 'TEXT_LAYER' | 'OCR';
  } | null;
  transformation: string | null;
  reviewRequired: boolean;
  correctedAt: string | null;
  correctedBy: string | null;
  /** A person confirmed the reading as it stands ("Mark as reviewed"); null until then. */
  reviewedAt: string | null;
  reviewedBy: string | null;
  corrections: Correction[];
}

export interface LineCell {
  ref: string;
  type: string;
  rawText: string;
  page: number;
  bbox: BoundingBox | null;
  confidence: number | null;
  origin?: 'TEXT_LAYER' | 'OCR' | null;
}

export interface ExtractedLine {
  id: string;
  lineNo: number;
  description: string | null;
  quantity: string | null;
  unit: string | null;
  unitPrice: string | null;
  discount: string | null;
  taxRate: string | null;
  taxAmount: string | null;
  lineTotal: string | null;
  page: number | null;
  bbox: BoundingBox | null;
  confidence: number | null;
  /** Null for demo seed records, which were never read from a document. */
  cells: LineCell[] | null;
  source: FieldSource;
  reviewRequired: boolean;
}

export interface Extraction {
  /** Null when no extraction has run for this invoice. */
  providerMode: ProviderMode | null;
  pagesComplete: boolean | null;
  pageCount: number | null;
  warnings: string[];
  normalize: {
    state: NormalizeState;
    modelId: string | null;
    region: string | null;
    promptVersion: string | null;
  };
  fields: ExtractedField[];
  lineItems: ExtractedLine[];
  summary: {
    totalFields: number;
    fieldsNeedingReview: number;
    fieldsWithoutLocation: number;
  };
}
