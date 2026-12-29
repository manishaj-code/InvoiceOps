"""Line items of the local pipeline on table layouts the rules were not written against.

Documents are built here (tests/pdf_builder.py). Expected rows and cells come from what each
document prints.
"""

import json
from pathlib import Path

import pytest

from app.core.limits import LocalLimits
from app.schemas.expense import FieldOrigin, LineItem
from app.schemas.local import LocalExtractionResponse
from tests.conftest import make_settings
from tests.pdf_builder import TextItem, image_pdf, make_pdf, render_image
from tests.test_local_fields import TAX_INVOICE

pytest.importorskip("pdfplumber", reason="local extras not installed (requirements-local.txt)")

from app.extractors.pdf_text import read_pdf  # noqa: E402

LIMITS = LocalLimits.from_settings(make_settings())
DEMO_DIR = Path(__file__).resolve().parents[3] / "demo" / "invoices"


def read(*pages: list[TextItem]) -> LocalExtractionResponse:
    return read_pdf(make_pdf(list(pages)), LIMITS)


def rows(response: LocalExtractionResponse) -> list[dict[str, str]]:
    return [{c.type: c.rawText for c in item.cells} for item in response.mapped.lineItems]


HEADER: list[TextItem] = [
    (40, 200, 10, "Description"),
    (300, 200, 10, "Qty"),
    (380, 200, 10, "Unit Price"),
    (480, 200, 10, "Amount"),
]


def row(top: float, description: str, qty: str, price: str, amount: str) -> list[TextItem]:
    return [
        (40, top, 10, description),
        (300, top, 10, qty),
        (380, top, 10, price),
        (480, top, 10, amount),
    ]


SUMMARY: list[TextItem] = [(380, 330, 10, "Subtotal"), (480, 330, 10, "1,500.00")]


def test_rows_become_line_items_with_typed_cells() -> None:
    response = read(
        [
            *HEADER,
            *row(220, "Widget", "2", "250.00", "500.00"),
            *row(240, "Gadget", "4", "250.00", "1,000.00"),
            *SUMMARY,
        ]
    )

    assert rows(response) == [
        {"ITEM": "Widget", "QUANTITY": "2", "UNIT_PRICE": "250.00", "PRICE": "500.00"},
        {"ITEM": "Gadget", "QUANTITY": "4", "UNIT_PRICE": "250.00", "PRICE": "1,000.00"},
    ]
    assert [i.lineNo for i in response.mapped.lineItems] == [1, 2]
    first = response.mapped.lineItems[0].cells[0]
    assert first.confidence is None and first.origin is FieldOrigin.TEXT_LAYER
    assert first.bbox is not None and 0.05 < first.bbox.left < 0.08  # x = 40 of 595


def test_every_cell_is_cited_by_its_own_box_inside_its_column() -> None:
    cells = {
        c.type: c
        for c in read([*HEADER, *row(220, "Widget", "2", "250.00", "500.00")])
        .mapped.lineItems[0]
        .cells
    }

    item, quantity, price = cells["ITEM"].bbox, cells["QUANTITY"].bbox, cells["PRICE"].bbox
    assert item is not None and quantity is not None and price is not None
    assert item.left < quantity.left < price.left
    refs = [c.ref for c in cells.values()]
    assert len(set(refs)) == len(refs)


def test_a_wrapped_description_is_one_cell_over_both_lines() -> None:
    items: list[TextItem] = [
        *HEADER,
        (40, 220, 10, "Annual maintenance contract for"),
        (300, 220, 10, "2"),
        (380, 220, 10, "500.00"),
        (480, 220, 10, "1,000.00"),
        (40, 232, 10, "premises and equipment"),
        *row(256, "Spare parts", "1", "500.00", "500.00"),
        *SUMMARY,
    ]
    response = read(items)

    assert [r["ITEM"] for r in rows(response)] == [
        "Annual maintenance contract for premises and equipment",
        "Spare parts",
    ]
    first = response.mapped.lineItems[0].cells[0]
    assert first.bbox is not None
    assert first.bbox.height > 0.02  # the union of two text lines, not one


def test_extra_columns_are_typed_and_codes_are_skipped() -> None:
    header: list[TextItem] = [
        (40, 200, 9, "Sr No"),
        (90, 200, 9, "Item Description"),
        (220, 200, 9, "HSN"),
        (280, 200, 9, "Qty"),
        (320, 200, 9, "UoM"),
        (360, 200, 9, "Rate"),
        (410, 200, 9, "Disc %"),
        (450, 200, 9, "GST %"),
        (500, 200, 9, "Amount"),
    ]
    body: list[TextItem] = [
        (40, 220, 9, "1"),
        (90, 220, 9, "Widget A"),
        (220, 220, 9, "9983"),
        (285, 220, 9, "3"),
        (320, 220, 9, "Nos"),
        (360, 220, 9, "100.00"),
        (415, 220, 9, "5%"),
        (455, 220, 9, "18%"),
        (500, 220, 9, "336.30"),
    ]
    response = read([*header, *body, (400, 300, 9, "Total"), (500, 300, 9, "336.30")])

    assert rows(response) == [
        {
            "ITEM": "Widget A",
            "QUANTITY": "3",
            "UNIT": "Nos",
            "UNIT_PRICE": "100.00",
            "DISCOUNT": "5%",
            "TAX_RATE": "18%",
            "PRICE": "336.30",
        }
    ]  # the serial number and the HSN code are not line values


def test_an_item_named_like_a_total_is_not_a_summary_line() -> None:
    response = read([*HEADER, *row(220, "Total Station rental", "1", "900.00", "900.00"), *SUMMARY])

    assert [r["ITEM"] for r in rows(response)] == ["Total Station rental"]


def test_the_table_ends_at_the_summary_and_text_after_it_is_not_a_row() -> None:
    items = [
        *HEADER,
        *row(220, "Widget", "2", "250.00", "500.00"),
        (380, 250, 10, "Sales Tax 8%"),
        (480, 250, 10, "40.00"),
        *row(270, "Not a row", "9", "9.00", "81.00"),
    ]

    assert [r["ITEM"] for r in rows(read(items))] == ["Widget"]


def test_numbers_far_below_the_table_are_not_rows() -> None:
    items = [
        *HEADER,
        *row(220, "Widget", "2", "250.00", "500.00"),
        *row(520, "Unrelated", "1", "1.00", "1.00"),
    ]

    assert [r["ITEM"] for r in rows(read(items))] == ["Widget"]


def test_a_table_without_a_description_column_still_gives_rows() -> None:
    header: list[TextItem] = [
        (300, 200, 10, "Qty"),
        (380, 200, 10, "Rate"),
        (480, 200, 10, "Amount"),
    ]
    response = read(
        [*header, (300, 220, 10, "3"), (380, 220, 10, "10.00"), (480, 220, 10, "30.00")]
    )

    assert rows(response) == [{"QUANTITY": "3", "UNIT_PRICE": "10.00", "PRICE": "30.00"}]


def test_a_table_continues_on_the_next_page_under_a_repeated_header() -> None:
    page_one = [*HEADER, *row(220, "First", "1", "10.00", "10.00")]
    page_two = [*HEADER, *row(220, "Second", "2", "10.00", "20.00"), *SUMMARY]
    response = read(page_one, page_two)

    assert [(i.lineNo, i.cells[0].page, i.cells[0].rawText) for i in response.mapped.lineItems] == [
        (1, 1, "First"),
        (2, 2, "Second"),
    ]


def test_a_header_with_no_rows_is_reported_not_invented() -> None:
    response = read([*HEADER, *SUMMARY])

    assert response.mapped.lineItems == []
    assert any("header was found on page 1 but no rows" in w for w in response.warnings)


def test_text_that_fits_no_column_is_left_out_and_reported() -> None:
    stray: list[TextItem] = [(560, 220, 10, "ref")]
    response = read([*HEADER, *row(220, "Widget", "2", "250.00", "500.00"), *stray])

    assert rows(response) == [
        {"ITEM": "Widget", "QUANTITY": "2", "UNIT_PRICE": "250.00", "PRICE": "500.00"}
    ]
    assert any("fit no column" in w for w in response.warnings)


def test_a_document_without_a_table_has_no_line_items() -> None:
    response = read([(40, 40, 14, "Hello"), (40, 80, 10, "Invoice No: A-1")])

    assert response.mapped.lineItems == []


def test_the_bundled_demo_invoices_give_their_expected_line_counts() -> None:
    """A regression guard on the 7 fictional demo PDFs the rules were developed on; not an
    accuracy estimate (they share one template)."""
    labels = json.loads((DEMO_DIR / "labels.json").read_text(encoding="utf-8"))
    for name, truth in labels.items():
        response = read_pdf((DEMO_DIR / name).read_bytes(), LIMITS)
        items: list[LineItem] = response.mapped.lineItems
        assert len(items) == truth["lineItemCount"], name


def test_a_scanned_invoice_keeps_its_line_items_with_the_engines_scores() -> None:
    pytest.importorskip("rapidocr_onnxruntime", reason="OCR libraries not installed")

    response = read_pdf(image_pdf(render_image(TAX_INVOICE)), LIMITS)

    [item] = rows(response)
    assert item["ITEM"].replace(" ", "") == "Consultinghours"  # OCR may drop spaces
    assert item["PRICE"] == "12,500.00" and item["UNIT_PRICE"] == "1,250.00"
    for cell in response.mapped.lineItems[0].cells:
        assert cell.origin is FieldOrigin.OCR
        assert cell.confidence is not None and 0 < cell.confidence <= 100


@pytest.mark.parametrize("qty_x", [477, 486])  # past the narrow "Qty" header, both ways
def test_right_aligned_numbers_sit_in_their_own_columns_never_merged(qty_x: int) -> None:
    header: list[TextItem] = [
        (109, 200, 9, "Description"),
        (441, 200, 9, "Qty"),
        (502, 200, 9, "Unit Price"),
        (609, 200, 9, "Amount"),
    ]
    body: list[TextItem] = [
        (109, 225, 9, "Chairs"),
        (qty_x, 225, 9, "5"),
        (546, 225, 9, "$320.00"),
        (643, 225, 9, "$1,600.00"),
    ]
    response = read([*header, *body, (100, 290, 9, "Subtotal"), (650, 290, 9, "$1,600.00")])

    assert rows(response) == [
        {"ITEM": "Chairs", "QUANTITY": "5", "UNIT_PRICE": "$320.00", "PRICE": "$1,600.00"}
    ]
