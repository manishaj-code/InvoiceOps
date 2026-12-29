import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import type { Size } from './bbox';
import { HighlightLayer, type HighlightBox } from './HighlightLayer';

/** One page drawn to a canvas, `width` CSS pixels wide. */
export function PdfPage({
  document,
  pageNumber,
  width,
  boxes,
  onSelect,
  onError,
}: {
  document: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  boxes: HighlightBox[];
  onSelect?: (id: string) => void;
  onError: (error: Error) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState<PDFPageProxy | null>(null);

  useEffect(() => {
    let current = true;
    document.getPage(pageNumber).then(
      (loaded) => current && setPage(loaded),
      (error: Error) => current && onError(error),
    );
    return () => {
      current = false;
    };
  }, [document, pageNumber, onError]);

  // The viewport includes the page's own /Rotate, and so does the overlay.
  const natural = page?.getViewport({ scale: 1 });
  const scale = natural ? width / natural.width : 0;
  const size: Size | null = natural ? { width, height: natural.height * scale } : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!page || !canvas || scale === 0) return;
    const ratio = window.devicePixelRatio || 1;
    const viewport = page.getViewport({ scale: scale * ratio });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const task = page.render({ canvas, viewport });
    task.promise.catch((error: Error) => {
      // Expected when zoom or page changes before the last draw finished.
      if (error.name !== 'RenderingCancelledException') onError(error);
    });
    return () => task.cancel();
  }, [page, scale, onError]);

  return (
    <div className="relative mx-auto w-fit bg-white shadow-sm">
      <canvas ref={canvasRef} aria-label={`Page ${pageNumber}`} role="img" style={size ?? undefined} />
      {size && <HighlightLayer boxes={boxes} size={size} onSelect={onSelect} />}
    </div>
  );
}
