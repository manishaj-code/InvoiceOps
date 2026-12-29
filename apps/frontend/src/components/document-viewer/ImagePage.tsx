import { useEffect, useRef, useState } from 'react';
import { HighlightLayer, type HighlightBox } from './HighlightLayer';

/** A JPEG or PNG document: a single page with the same overlay as a PDF page. */
export function ImagePage({
  blob,
  fileName,
  width,
  boxes,
  onSelect,
  onError,
}: {
  blob: Blob;
  fileName: string;
  width: number;
  boxes: HighlightBox[];
  onSelect?: (id: string) => void;
  onError: (error: Error) => void;
}) {
  const imageRef = useRef<HTMLImageElement>(null);
  /** Height over width, known once the image has loaded. */
  const [aspect, setAspect] = useState<number | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (imageRef.current) imageRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  return (
    <div className="relative mx-auto w-fit bg-white shadow-sm">
      <img
        ref={imageRef}
        alt={fileName}
        className="max-w-none"
        style={{ width }}
        onLoad={(event) => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          if (naturalWidth > 0) setAspect(naturalHeight / naturalWidth);
        }}
        onError={() => onError(new Error('The image could not be displayed'))}
      />
      {aspect !== null && (
        <HighlightLayer boxes={boxes} size={{ width, height: width * aspect }} onSelect={onSelect} />
      )}
    </div>
  );
}
