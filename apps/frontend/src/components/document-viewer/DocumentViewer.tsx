import { ChevronLeft, ChevronRight, Download, Maximize, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { saveFile } from '@/utils/save-file';
import type { HighlightBox } from './HighlightLayer';
import { ImagePage } from './ImagePage';
import { PdfPage } from './PdfPage';
import { usePdfDocument } from './use-pdf-document';

/** Zoom is relative to the panel width: 100% is "fit". */
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
/** Used until the panel has been measured. */
const DEFAULT_WIDTH = 640;
const NO_BOXES: HighlightBox[] = [];

function usePanelWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const measured = Math.floor(entry.contentRect.width);
      if (measured > 0) setWidth(measured);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function ToolButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button variant="ghost" size="icon" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}

/** Mount with a `key` per document, so page and zoom start fresh. */
export function DocumentViewer({
  blob,
  mimeType,
  fileName,
  highlights = NO_BOXES,
  onSelect,
}: {
  blob: Blob;
  mimeType: string;
  fileName: string;
  highlights?: HighlightBox[];
  /** Called with a box's id when it is clicked. */
  onSelect?: (id: string) => void;
}) {
  const isPdf = mimeType === 'application/pdf';
  const [panelRef, panelWidth] = usePanelWidth();
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const [failure, setFailure] = useState<string | null>(null);
  const onError = useCallback((error: Error) => setFailure(error.message), []);
  const pdf = usePdfDocument(isPdf ? blob : null, onError);
  const pageCount = isPdf ? (pdf?.numPages ?? 0) : 1;

  // Selecting a source elsewhere turns to its page, once per selection.
  const active = highlights.find((box) => box.active);
  const activeKey = active ? (active.focusKey ?? `${active.label}:${active.page}`) : null;
  const [followed, setFollowed] = useState<string | null>(null);
  if (activeKey !== followed) {
    setFollowed(activeKey);
    if (active) setPage(active.page);
  }

  const width = Math.round(panelWidth * zoom);
  const boxes = highlights.filter((box) => box.page === page);
  const step = ZOOM_STEPS.indexOf(zoom);

  return (
    <section aria-label="Document viewer" className="rounded-lg border">
      <div role="toolbar" aria-label="Viewer controls" className="flex flex-wrap items-center gap-1 border-b p-1">
        <ToolButton label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <ChevronLeft aria-hidden />
        </ToolButton>
        <span aria-live="polite" className="min-w-14 text-center text-sm tabular-nums">
          {pageCount ? `${page} / ${pageCount}` : '…'}
        </span>
        <ToolButton label="Next page" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>
          <ChevronRight aria-hidden />
        </ToolButton>
        <ToolButton label="Zoom out" disabled={step <= 0} onClick={() => setZoom(ZOOM_STEPS[step - 1])}>
          <Minus aria-hidden />
        </ToolButton>
        <span className="min-w-12 text-center text-sm tabular-nums">{Math.round(zoom * 100)}%</span>
        <ToolButton
          label="Zoom in"
          disabled={step >= ZOOM_STEPS.length - 1}
          onClick={() => setZoom(ZOOM_STEPS[step + 1])}
        >
          <Plus aria-hidden />
        </ToolButton>
        <ToolButton label="Fit to width" disabled={zoom === 1} onClick={() => setZoom(1)}>
          <Maximize aria-hidden />
        </ToolButton>
        <div className="ml-auto">
          <ToolButton label="Download" onClick={() => saveFile(blob, fileName)}>
            <Download aria-hidden />
          </ToolButton>
        </div>
      </div>
      <div className="max-h-[75vh] overflow-auto bg-muted p-3">
        {/* Measured without the scrolled content, so zooming never feeds back. */}
        <div ref={panelRef} aria-hidden className="w-full" />
        {failure ? (
          <p role="alert" className="p-4 text-destructive">
            The document could not be displayed: {failure}. You can still download it.
          </p>
        ) : !isPdf ? (
          <ImagePage
            blob={blob}
            fileName={fileName}
            width={width}
            boxes={boxes}
            onSelect={onSelect}
            onError={onError}
          />
        ) : pdf ? (
          <PdfPage
            document={pdf}
            pageNumber={page}
            width={width}
            boxes={boxes}
            onSelect={onSelect}
            onError={onError}
          />
        ) : (
          <p role="status" className="p-4 text-sm text-muted-foreground">
            Opening document…
          </p>
        )}
      </div>
    </section>
  );
}
