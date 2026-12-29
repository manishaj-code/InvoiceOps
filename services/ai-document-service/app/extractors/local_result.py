"""Builds the response of a local extraction from its pages (docs/31)."""

from typing import Any

from app.extractors.local_fields import map_fields
from app.extractors.local_tables import find_line_items
from app.extractors.pdf_words import PageText
from app.schemas.expense import ExpenseResult, ProviderMode
from app.schemas.local import LocalEngine, LocalExtractionResponse


def _evidence(page: PageText, engine: str) -> dict[str, Any]:
    """The page as read, kept with the result so every field can be traced to its source."""
    return {
        "engine": engine,
        "page": page.number,
        "width": page.width,
        "height": page.height,
        "segments": [
            {
                "text": s.text,
                "x0": s.x0,
                "top": s.top,
                "x1": s.x1,
                "bottom": s.bottom,
                "size": s.size,
                "confidence": s.confidence,
            }
            for s in page.segments
        ],
    }


def build_response(
    pages: list[PageText], warnings: list[str], engine: LocalEngine, ocr_engine: str
) -> LocalExtractionResponse:
    table = find_line_items(pages)
    mapped = map_fields(pages, table.item_cells)
    all_warnings = list(warnings)
    ocr_pages = [str(page.number) for page in pages if page.read_by_ocr]
    if ocr_pages:
        all_warnings.append(
            f"Page(s) {', '.join(ocr_pages)} were read by OCR; check amounts, dates and "
            "identifiers against the document"
        )
    all_warnings.extend(mapped.warnings)
    all_warnings.extend(table.warnings)
    result = ExpenseResult(
        providerMode=ProviderMode.LOCAL,
        pageCount=len(pages),
        fields=mapped.fields,
        lineItems=table.items,
        warnings=all_warnings,
        rawPages=[_evidence(p, ocr_engine if p.read_by_ocr else engine.name) for p in pages],
    )
    return LocalExtractionResponse(
        providerMode=ProviderMode.LOCAL,
        engine=engine,
        complete=True,
        pageCount=len(pages),
        warnings=all_warnings,
        mapped=result,
    )
