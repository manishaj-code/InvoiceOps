"""Reads a PDF in memory: the text layer where there is one, OCR on pages without (docs/31).

A page with a text layer is read exactly (no confidence); a page without one is rendered in
memory and read by OCR (confidence from the engine). Nothing is written to disk.
"""

import importlib.util
import io
import time
from importlib.metadata import version

from pdfminer.pdfdocument import PDFPasswordIncorrect
from pdfplumber import open as open_pdf
from pdfplumber.pdf import PDF
from pdfplumber.utils.exceptions import PdfminerException

from app.core.limits import LocalLimits
from app.extractors.local_errors import (
    LocalFailure,
    budget_exceeded,
    no_text_found,
    no_text_layer,
    sideways_text,
    too_many_pages,
    unreadable,
)
from app.extractors.local_result import build_response
from app.extractors.ocr import OCR_NAME, ocr_version, read_lines, to_page_text
from app.extractors.page_images import render_page
from app.extractors.pdf_words import PageText, page_text
from app.schemas.local import LocalEngine, LocalExtractionResponse


def _open(data: bytes) -> PDF:
    try:
        return open_pdf(io.BytesIO(data))
    except PdfminerException as error:
        reason = (
            "it is password protected"
            if error.args and isinstance(error.args[0], PDFPasswordIncorrect)
            else "it is damaged or is not a PDF"
        )
        raise unreadable(reason) from error
    except Exception as error:  # damaged files raise a variety of parser errors
        raise unreadable("it is damaged or is not a PDF") from error


def _ocr_installed() -> bool:
    return importlib.util.find_spec("rapidocr_onnxruntime") is not None


def _read_by_ocr(
    data: bytes, numbers: list[int], limits: LocalLimits, started: float
) -> dict[int, PageText]:
    """OCR of the given 1-based pages, rendered one at a time to keep memory low."""
    import pypdfium2

    document = pypdfium2.PdfDocument(data)
    read: dict[int, PageText] = {}
    try:
        for number in numbers:
            if time.monotonic() - started > limits.timeout_seconds:
                raise budget_exceeded(limits.timeout_seconds)
            image = render_page(document, number - 1, limits)
            height, width = image.shape[:2]
            lines = read_lines(image)
            if lines:
                points = document[number - 1].get_size()[0]
                read[number] = to_page_text(lines, number, width, height, points)
            del image
    finally:
        document.close()
    return read


def read_pdf(data: bytes, limits: LocalLimits) -> LocalExtractionResponse:
    started = time.monotonic()
    with _open(data) as pdf:
        if len(pdf.pages) > limits.max_pages:
            raise too_many_pages(len(pdf.pages), limits.max_pages)
        pages: list[PageText] = []
        for number, raw_page in enumerate(pdf.pages, start=1):
            if time.monotonic() - started > limits.timeout_seconds:
                raise budget_exceeded(limits.timeout_seconds)
            pages.append(page_text(raw_page, number))

    warnings: list[str] = []
    blank = [p.number for p in pages if not p.segments and not p.ignored_words]
    if blank and _ocr_installed():
        by_ocr = _read_by_ocr(data, blank, limits, started)
        pages = [by_ocr.get(p.number, p) for p in pages]
    for page in pages:
        if not page.segments and not page.ignored_words:
            note = "was not read" if not _ocr_installed() else "has no readable text"
            warnings.append(f"Page {page.number} has no text layer and {note}")
        if page.rotation and not page.read_by_ocr:
            warnings.append(
                f"Page {page.number} is rotated {page.rotation} degrees; its text may be misread"
            )
        if page.ignored_words:
            warnings.append(
                f"Page {page.number}: {page.ignored_words} words not set horizontally were skipped"
            )
    if not any(page.segments for page in pages):
        _fail_without_text(pages, blank)

    used_ocr = any(page.read_by_ocr for page in pages)
    engine = LocalEngine(
        name="pdfplumber", version=version("pdfplumber"), ocr=ocr_version() if used_ocr else None
    )
    return build_response(pages, warnings, engine, OCR_NAME)


def _fail_without_text(pages: list[PageText], blank: list[int]) -> None:
    """Nothing was readable anywhere: say why, in the way the user can act on."""
    if any(page.ignored_words for page in pages):
        raise sideways_text()
    raise no_text_found() if blank and _ocr_installed() else no_text_layer()


__all__ = ["LocalFailure", "read_pdf"]
