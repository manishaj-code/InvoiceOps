"""Scanned pages and images are read by OCR, in memory, with the engine's own scores.

The pictures are drawn here from the same layouts as the text-layer tests, so the expected
values are what the page prints. They are crisp (easy for OCR) unless a test degrades them.
"""

import sys

import pytest

from app.core.limits import LocalLimits
from app.extractors.local_errors import LocalFailure
from app.schemas.expense import FieldOrigin
from app.schemas.field_keys import FieldKey
from app.schemas.local import LocalExtractionResponse
from tests.conftest import make_settings
from tests.pdf_builder import TextItem, image_pdf, join_pdfs, make_pdf, png_bytes, render_image
from tests.test_local_fields import TAX_INVOICE, by_key, texts

pytest.importorskip(
    "rapidocr_onnxruntime", reason="OCR libraries not installed (requirements-local.txt)"
)

from app.extractors.image_text import read_image  # noqa: E402
from app.extractors.pdf_text import read_pdf  # noqa: E402

LIMITS = LocalLimits.from_settings(make_settings())

EXACT = {
    FieldKey.VENDOR_NAME: "Blue Harbor Traders",
    FieldKey.VENDOR_GSTIN: "29BBBBB1111B1Z2",
    FieldKey.CUSTOMER_GSTIN: "27AAACA1234A1Z5",
    FieldKey.INVOICE_NUMBER: "BH/2026/0098",
    FieldKey.INVOICE_DATE: "15 Jan 2027",
    FieldKey.INVOICE_DUE_DATE: "14/02/2027",
    FieldKey.INVOICE_PO_NUMBER: "PO-7731",
    FieldKey.CUSTOMER_NAME: "Acme Retail Pvt Ltd",
    FieldKey.AMOUNT_SUBTOTAL: "12,500.00",
    FieldKey.TAX_IGST: "2,250.00",
    FieldKey.AMOUNT_TOTAL: "INR 14,750.00",
}


def check_ocr_fields(response: LocalExtractionResponse, *, spaces_kept: bool = True) -> None:
    """The fields are what the page prints. After a re-render OCR sometimes drops spaces, so
    `spaces_kept=False` compares the characters only (and expects the run-together warning)."""

    def same(read: str, printed: str) -> bool:
        return read == printed if spaces_kept else read.replace(" ", "") == printed.replace(" ", "")

    for key, value in EXACT.items():
        read = texts(response, key)
        assert len(read) == 1 and same(read[0], value), (key, read)
    for item in response.mapped.fields:
        assert item.origin is FieldOrigin.OCR
        assert item.confidence is not None and 0 < item.confidence <= 100  # the engine's score
        assert item.bbox is not None
        assert 0 <= item.bbox.left <= 1 and 0 <= item.bbox.top <= 1
        assert item.bbox.left + item.bbox.width <= 1.001
        assert item.bbox.top + item.bbox.height <= 1.001
    assert response.engine.ocr is not None and "rapidocr" in response.engine.ocr
    assert any("read by OCR" in w for w in response.warnings)


def test_a_clean_image_is_read_with_the_engines_own_confidence() -> None:
    response = read_image(png_bytes(render_image(TAX_INVOICE)), LIMITS)

    check_ocr_fields(response)
    assert response.engine.name == "rapidocr-onnxruntime"


def test_a_scanned_pdf_page_without_a_text_layer_is_read_by_ocr() -> None:
    response = read_pdf(image_pdf(render_image(TAX_INVOICE)), LIMITS)

    # Re-rendered through PDF, this page loses some spaces in OCR (the same picture read as a
    # PNG keeps them), so the characters are compared and the lost spaces must be reported.
    check_ocr_fields(response, spaces_kept=False)
    assert any("customer.name" in w and "without spaces" in w for w in response.warnings)
    assert response.engine.name == "pdfplumber"  # the PDF reader; OCR is named separately
    assert response.mapped.rawPages[0]["engine"] == "rapidocr-onnxruntime"


def test_a_mixed_document_reads_each_page_the_way_it_can_be_read() -> None:
    page_two: list[TextItem] = [(350, 300, 10, "Amount Due"), (480, 300, 10, "250.00")]
    mixed = join_pdfs(make_pdf([TAX_INVOICE]), image_pdf(render_image(page_two)))

    response = read_pdf(mixed, LIMITS)

    typed = by_key(response)[FieldKey.INVOICE_NUMBER][0]
    assert (typed.origin, typed.confidence) == (FieldOrigin.TEXT_LAYER, None)  # exact, no score
    scanned = by_key(response)[FieldKey.AMOUNT_BALANCE_DUE][0]
    assert scanned.rawText == "250.00" and scanned.page == 2
    assert scanned.origin is FieldOrigin.OCR and scanned.confidence is not None
    assert [p["engine"] for p in response.mapped.rawPages] == ["pdfplumber", "rapidocr-onnxruntime"]
    assert any("Page(s) 2 were read by OCR" in w for w in response.warnings)


def test_a_poor_scan_never_yields_values_that_are_not_on_the_page() -> None:
    """Blur, noise and skew may cost fields or characters; they must never add text."""
    scan = render_image(TAX_INVOICE, blur=1.2, noise=25, skew=1.5)

    try:
        response = read_image(png_bytes(scan), LIMITS)
    except LocalFailure as failure:
        assert failure.code == "LOCAL_NO_TEXT"
        return
    read_text = " ".join(s["text"] for s in response.mapped.rawPages[0]["segments"])
    for item in response.mapped.fields:
        assert item.rawText in read_text  # exactly what OCR read, never a repaired value
        assert item.confidence is not None and item.confidence <= 100


def test_a_blank_image_says_nothing_was_readable() -> None:
    with pytest.raises(LocalFailure) as raised:
        read_image(png_bytes(render_image([])), LIMITS)

    assert raised.value.code == "LOCAL_NO_TEXT"
    assert raised.value.retryable is False
    assert "clearer copy" in raised.value.message


def test_a_photo_is_brought_to_the_long_side_cap_before_reading() -> None:
    from PIL import Image

    from app.extractors.ocr import MAX_LONG_SIDE
    from app.extractors.page_images import decode_image

    big = png_bytes(Image.new("RGB", (4000, 3000), "white"))

    decoded = decode_image(big)

    assert max(decoded.shape[:2]) == MAX_LONG_SIDE and decoded.shape[2] == 3


def test_without_the_ocr_libraries_a_scan_is_refused_not_misread(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setitem(sys.modules, "rapidocr_onnxruntime", None)  # makes the import fail

    with pytest.raises(LocalFailure) as scanned:
        read_pdf(image_pdf(render_image(TAX_INVOICE)), LIMITS)
    with pytest.raises(LocalFailure) as image:
        read_image(png_bytes(render_image(TAX_INVOICE)), LIMITS)

    assert scanned.value.code == image.value.code == "LOCAL_OCR_UNAVAILABLE"


def test_without_ocr_a_blank_trailing_page_is_noted_not_fatal(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setitem(sys.modules, "rapidocr_onnxruntime", None)
    document = join_pdfs(make_pdf([TAX_INVOICE]), image_pdf(render_image([])))

    response = read_pdf(document, LIMITS)

    assert texts(response, FieldKey.INVOICE_NUMBER) == ["BH/2026/0098"]
    assert any("Page 2 has no text layer and was not read" in w for w in response.warnings)


def test_a_single_digit_quantity_in_a_table_is_read_from_an_image() -> None:
    """The engine scores a lone digit just under its default cutoff and used to drop it."""
    items: list[TextItem] = [
        (40, 40, 16, "Blue Harbor Traders"),
        (400, 70, 10, "Inv No: BH/2026/0098"),
        (40, 220, 10, "Description"),
        (300, 220, 10, "Qty"),
        (380, 220, 10, "Rate"),
        (480, 220, 10, "Amount"),
        (40, 244, 10, "Cloud consulting"),
        (305, 244, 10, "1"),
        (380, 244, 10, "500.00"),
        (480, 244, 10, "500.00"),
        (40, 268, 10, "Data support"),
        (305, 268, 10, "5"),
        (380, 268, 10, "200.00"),
        (480, 268, 10, "1,000.00"),
        (380, 330, 10, "Subtotal"),
        (480, 330, 10, "1,500.00"),
    ]

    response = read_image(png_bytes(render_image(items)), LIMITS)

    quantities = [
        cell.rawText
        for line in response.mapped.lineItems
        for cell in line.cells
        if cell.type == "QUANTITY"
    ]
    assert quantities == ["1", "5"]
