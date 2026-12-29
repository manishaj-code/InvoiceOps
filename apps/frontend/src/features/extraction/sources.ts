/** Every place on the document that a value or line was read from. */
import type { HighlightBox } from "@/components/document-viewer/HighlightLayer";
import type { Extraction, ExtractedLine, LineCell } from "@/types/extraction";
import { fieldLabel } from "./presentation";

export type SourceTab = "fields" | "lines";

export interface Selection {
  id: string;
  /** Where it was chosen: the other side is the one scrolled into view. */
  from: "panel" | "viewer";
  /** Changes on every choice, so choosing the same source again turns back to it. */
  nonce: number;
}

export const cellSourceId = (line: ExtractedLine, cell: LineCell) =>
  `${line.id}:${cell.ref}`;

const CELL_LABELS: Record<string, string> = {
  ITEM: "description",
  QUANTITY: "quantity",
  UNIT_PRICE: "unit price",
  PRICE: "line total",
};

type Source = Required<Pick<HighlightBox, "id" | "page" | "bbox" | "label">> & {
  tab: SourceTab;
};

function listSources({ fields, lineItems }: Extraction): Source[] {
  const sources: Source[] = [];
  for (const field of fields) {
    if (field.bbox && field.page) {
      const { id, page, bbox } = field;
      sources.push({
        id,
        page,
        bbox,
        label: fieldLabel(field.fieldKey),
        tab: "fields",
      });
    }
  }
  for (const line of lineItems) {
    const label = `Line ${line.lineNo}`;
    if (line.bbox && line.page) {
      sources.push({
        id: line.id,
        page: line.page,
        bbox: line.bbox,
        label,
        tab: "lines",
      });
    }
    for (const cell of line.cells ?? []) {
      if (!cell.bbox) continue;
      sources.push({
        id: cellSourceId(line, cell),
        page: cell.page,
        bbox: cell.bbox,
        label: `${label} ${CELL_LABELS[cell.type] ?? cell.type.toLowerCase()}`,
        tab: "lines",
      });
    }
  }
  return sources;
}

const area = ({ bbox }: Source) => (bbox ? bbox.width * bbox.height : 0);

export function buildHighlights(
  extraction: Extraction,
  selection: Selection | null,
) {
  // Largest first, so a small box inside a bigger one stays clickable on top.
  const sources = listSources(extraction).sort((a, b) => area(b) - area(a));
  const tabs = new Map(sources.map((source) => [source.id, source.tab]));
  const highlights: HighlightBox[] = sources.map(
    ({ id, page, bbox, label }) => {
      const active = selection?.id === id;
      return {
        id,
        page,
        bbox,
        label,
        active,
        ...(active && {
          focusKey: `${id}:${selection.nonce}`,
          reveal: selection.from === "panel",
        }),
      };
    },
  );
  return { highlights, tabs };
}
