import { cn } from 'cn';
import { Upload } from 'lucide-react';
import { useState, type DragEvent } from 'react';

/**
 * A large drop target that also opens the file picker. The label makes the whole
 * area clickable by mouse or keyboard; checking the files is the caller's job.
 */
export function FileDropZone({
  title,
  hint,
  inputLabel,
  accept,
  multiple = true,
  compact = false,
  onFiles,
}: {
  title: string;
  /** Limits and accepted types, shown under the title. */
  hint: string;
  /** Accessible name of the hidden file input. */
  inputLabel: string;
  accept: string;
  multiple?: boolean;
  /** For a narrow column: less padding and smaller text. */
  compact?: boolean;
  onFiles: (files: File[]) => void;
}) {
  const [over, setOver] = useState(false);

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) onFiles(files);
  };

  return (
    <label
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={cn(
        'flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-input bg-muted/40 p-10 text-center transition-colors',
        'hover:border-primary/60 focus-within:ring-[3px] focus-within:ring-ring/50',
        compact && 'p-4 [&>span]:text-xs',
        over && 'border-primary bg-info-soft',
      )}
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-info-soft text-info-ink">
        <Upload aria-hidden className="size-5" />
      </span>
      <span className="font-medium">{title}</span>
      <span className="text-sm text-muted-foreground">{hint}</span>
      <input
        type="file"
        multiple={multiple}
        accept={accept}
        aria-label={inputLabel}
        className="sr-only"
        onChange={(event) => {
          onFiles(Array.from(event.target.files ?? []));
          // Lets the same file be chosen again.
          event.target.value = '';
        }}
      />
    </label>
  );
}

