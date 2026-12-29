# 18 – Source Traceability

## Data model
Each `InvoiceField`/`InvoiceLineItem` cell stores: `page` (1-based), `bbox {left, top, width, height}` normalised to 0–1 of the page (Textract convention; origin top-left), optional `polygon` (array of {x,y}), `rawText`, `confidence`, `evidence` (Textract block ids / candidate list), `source` (TEXTRACT/BEDROCK/MANUAL). Missing geometry = `null` – never synthesised.

## Rules
1. Geometry is stored exactly as returned by Textract. For Bedrock-normalised fields the geometry is inherited **only** from the Textract fields referenced by `sourceRefs`; if multiple refs, union bbox is computed per page by code and marked `derived:"union"`.
2. Fields with no geometry show "Source location unavailable" and are not claimed as traceable; the green banner in the screenshot ("All values are traceable") is shown **only** with real counts: "N of M fields have a source location".
3. Manual corrections keep original `extractedValue` and geometry of the original; UI shows "Corrected by X" with history, and the highlighted region remains the original source.
4. Multipage: clicking a field switches the viewer page then highlights.

## Coordinate conversion
For a rendered page canvas of CSS size `W×H` at zoom `z`: `x = left·W`, `y = top·H`, `w = width·W`, `h = height·H` (W/H already include zoom). Rotation: if Textract reports page rotation/orientation for images, geometry is relative to the *rotated* page; PDFs are rendered with pdf.js using `viewport.rotation` and the overlay is applied in the same viewport (documented test with a rotated fixture). Overlay is a sibling absolutely-positioned layer so it scales with zoom.

## Viewer (frontend)
`pdfjs-dist` renders pages to canvas; images use `<img>` with identical overlay logic. Toolbar: page n/N, zoom −/+/fit, download. Selecting a field in the right panel sets `activeFieldKey` in a store; the viewer scrolls to the page and draws the box (pulse animation, accessible `aria-label`). Click on a box selects the corresponding field (bidirectional).

Implementation (3C): `components/document-viewer` shows one page at a time and turns to the page of the active box. Zoom is relative to the panel width (100% = fit). `<DocumentViewer highlights={[{page,bbox,label,active}]}>` draws through `HighlightLayer` and `bboxToPixels()`. The pdf.js viewport already includes a page's `/Rotate`; whether Textract geometry matches that orientation is not yet verified (needs a live Textract call, session 9B).

Implementation (4D): `features/invoices/detail/ExtractionWorkspace` holds the selection (component state, no global store). `features/extraction/sources.ts` turns fields (`field.id`), lines (`line.id`) and line cells (`line.id:cell.ref`) into highlight boxes. Clicking a box opens the fields or line items tab and scrolls to the row; clicking a row turns to the page and scrolls to the box. All sources are outlined, the selected one is emphasised.

## Tests
Unit: coordinate conversion at zoom 0.5/1/2; fields without bbox; union bbox; multipage navigation (component test); corrected field retains original geometry.
