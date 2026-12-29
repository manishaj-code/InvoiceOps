// Which source label values read by the extraction provider carry. A local result
// is never labelled TEXTRACT (docs/31).
import type { FieldSource, ProviderMode } from '@prisma/client';

export function providerFieldSource(mode: ProviderMode): FieldSource {
  return mode === 'LOCAL' ? 'LOCAL_OCR' : 'TEXTRACT';
}
