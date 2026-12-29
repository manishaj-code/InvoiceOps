import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useState } from 'react';
import { loadPdf } from './pdf';

/** Opens a PDF blob and releases it, with its worker resources, on change. */
export function usePdfDocument(blob: Blob | null, onError: (error: Error) => void) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);

  useEffect(() => {
    if (!blob) return;
    let cancelled = false;
    let task: ReturnType<typeof loadPdf> | null = null;
    void (async () => {
      try {
        const data = await blob.arrayBuffer();
        if (cancelled) return;
        task = loadPdf(data);
        const loaded = await task.promise;
        if (!cancelled) setDocument(loaded);
      } catch (error) {
        if (!cancelled) onError(error as Error);
      }
    })();
    return () => {
      cancelled = true;
      setDocument(null);
      void task?.destroy();
    };
  }, [blob, onError]);

  return document;
}
