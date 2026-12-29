import { useEffect, useRef } from 'react';
import { bboxToPixels, type BoundingBox, type Rotation, type Size } from './bbox';

export interface HighlightBox {
  /** Identifies the source to `onSelect`; a box without one is not clickable. */
  id?: string;
  /** 1-based page number. */
  page: number;
  /** Null when the source location is unknown; nothing is drawn then. */
  bbox: BoundingBox | null;
  label: string;
  active: boolean;
  /** Changes when the same box is chosen again, so the viewer returns to it. */
  focusKey?: string;
  /** Scroll the box into view: it was chosen somewhere other than the page. */
  reveal?: boolean;
}

function Box({
  box,
  bbox,
  size,
  rotation,
  onSelect,
}: {
  box: HighlightBox;
  bbox: BoundingBox;
  size: Size;
  rotation: Rotation;
  onSelect?: (id: string) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const { x, y, width, height } = bboxToPixels(bbox, size, rotation);
  const revealKey = box.active && box.reveal ? (box.focusKey ?? box.label) : null;
  useEffect(() => {
    if (revealKey) ref.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [revealKey]);

  const shared = {
    'aria-label': `Source of ${box.label}`,
    'data-active': box.active,
    className: `absolute rounded-sm border-2 ${
      box.active ? 'animate-pulse border-primary bg-primary/15' : 'border-primary/40'
    }`,
    style: { left: x, top: y, width, height },
  };
  const { id } = box;
  if (!id || !onSelect) {
    return <div ref={ref as React.Ref<HTMLDivElement>} role="img" {...shared} />;
  }
  return (
    <button
      ref={ref as React.Ref<HTMLButtonElement>}
      type="button"
      title={box.label}
      data-source-outline=""
      aria-pressed={box.active}
      onClick={() => onSelect(id)}
      {...shared}
      className={`${shared.className} pointer-events-auto cursor-pointer hover:bg-primary/10 focus-visible:ring-2`}
    />
  );
}

/** Sibling of the page image, positioned over it, so it scales with zoom. */
export function HighlightLayer({
  boxes,
  size,
  rotation = 0,
  onSelect,
}: {
  boxes: HighlightBox[];
  size: Size;
  rotation?: Rotation;
  onSelect?: (id: string) => void;
}) {
  return (
    <div className="pointer-events-none absolute inset-0">
      {boxes.map((box, index) =>
        box.bbox ? (
          <Box
            key={box.id ?? `${box.label}-${index}`}
            box={box}
            bbox={box.bbox}
            size={size}
            rotation={rotation}
            onSelect={onSelect}
          />
        ) : null,
      )}
    </div>
  );
}
