"""An Indian GST invoice photographed as a PNG, read by OCR, mapped by the local rules (docs/31).

The lines below are what the OCR engine returned for a real test upload (text, box in points on
a 595 pt wide page, score). Nothing here calls the OCR engine: the tests fix the mapping and
table steps against this reading, which lost three things before these rules existed:
dates printed as 15-Dec-2026, a value split from its label as ": 29-Dec-2026", and an amount
column header whose rupee sign was read as "R". Expected values are what the document prints.
"""

import pytest

from app.extractors.local_labels import ValueKind, accepts
from app.extractors.local_result import build_response
from app.extractors.local_tables import _column_kind
from app.extractors.ocr import OcrLine, to_page_text
from app.schemas.field_keys import FieldKey
from app.schemas.local import LocalEngine, LocalExtractionResponse

WIDTH = 595.0
HEIGHT = 780.6

# (text, left, top, right, bottom, score)
OCR_LINES: list[tuple[str, float, float, float, float, float]] = [
    ("Acme Technologies Pvt. Ltd.", 124, 50, 361, 71, 91.0),
    ("INVOICE", 433, 51, 562, 78, 87.0),
    ("Innovate · Build · Grow", 123, 75, 272, 92, 83.0),
    ("Bill To:", 25, 134, 78, 155, 82.0),
    ("Invoice No.: INV-2026-1234", 372, 132, 573, 148, 92.0),
    ("Crest Infosystems Pvt Ltd", 24, 155, 207, 174, 92.0),
    ("Invoice Date : 15-Dec-2026", 372, 156, 562, 172, 86.0),
    ("123 Business Park,", 26, 177, 155, 195, 89.0),
    ("Due Date", 371, 178, 437, 194, 83.0),
    (": 29-Dec-2026", 452, 177, 562, 195, 87.0),
    ("Pune - 411001, Maharashtra, India", 26, 198, 256, 214, 94.0),
    ("GSTIN: 27AAACC1234F1Z5", 26, 219, 218, 235, 87.0),
    ("Description", 75, 272, 156, 291, 88.0),
    ("Qty", 305, 271, 335, 293, 75.0),
    ("Unit Price ()", 362, 268, 454, 291, 85.0),
    ("Amount (R)", 484, 272, 563, 291, 81.0),
    ("Cloud Consulting Services", 75, 308, 245, 325, 90.0),
    ("50,000.00", 383, 307, 454, 325, 83.0),
    ("50,000.00", 497, 308, 566, 325, 86.0),
    ("Data Engineering Support", 76, 340, 243, 358, 93.0),
    ("30,000.00", 384, 339, 454, 357, 86.0),
    ("30,000.00", 496, 339, 566, 357, 86.0),
    ("Annual Support & Maintenance", 75, 371, 277, 389, 91.0),
    ("20,000.00", 381, 368, 454, 391, 85.0),
    ("20,000.00", 496, 369, 567, 391, 88.0),
    ("Sub Total", 350, 406, 418, 425, 82.0),
    ("100,000.00", 485, 406, 567, 425, 88.0),
    ("CGST @ 9%", 351, 438, 437, 458, 78.0),
    ("9,000.00", 504, 437, 568, 458, 80.0),
    ("SGST @ 9%", 351, 471, 437, 489, 90.0),
    ("9,000.00", 504, 469, 569, 490, 73.0),
    ("Total Amount ()", 343, 505, 460, 524, 89.0),
    ("118,000.00", 487, 504, 569, 524, 85.0),
    ("Amount in Words:", 24, 545, 143, 560, 84.0),
    ("Rupees One Lakh Eighteen Thousand Only", 23, 564, 325, 583, 91.0),
    ("Payment Details:", 34, 613, 149, 632, 84.0),
    ("For Acme Technologies Pvt. Ltd.", 373, 611, 572, 626, 88.0),
    ("Bank Name", 33, 639, 113, 660, 90.0),
    (": HDFC Bank", 131, 642, 220, 659, 86.0),
    ("Account No.", 33, 665, 116, 683, 87.0),
    ("：50200012345678", 133, 666, 263, 681, 88.0),
    ("IFSC Code", 33, 688, 105, 708, 80.0),
    (": HDFC0001234", 134, 688, 241, 707, 87.0),
    ("Authorised Signatory", 413, 691, 535, 709, 91.0),
    ("Thank you for your business!", 218, 746, 386, 763, 92.0),
]


def read_invoice() -> LocalExtractionResponse:
    lines = [OcrLine(*row) for row in OCR_LINES]
    page = to_page_text(lines, 1, int(WIDTH), int(HEIGHT), WIDTH)  # one pixel per point
    engine = LocalEngine(name="test-ocr", version="0", ocr="test-ocr")
    return build_response([page], [], engine, "test-ocr")


def printed(response: LocalExtractionResponse) -> dict[FieldKey, list[str]]:
    grouped: dict[FieldKey, list[str]] = {}
    for item in response.mapped.fields:
        assert item.fieldKey is not None
        grouped.setdefault(item.fieldKey, []).append(item.rawText)
    return grouped


def test_a_date_printed_with_a_month_name_between_hyphens_is_read() -> None:
    fields = printed(read_invoice())
    assert fields[FieldKey.INVOICE_DATE] == ["15-Dec-2026"]


def test_a_value_whose_colon_was_split_from_its_label_is_still_the_value() -> None:
    fields = printed(read_invoice())
    assert fields[FieldKey.INVOICE_DUE_DATE] == ["29-Dec-2026"]


def test_the_table_is_found_when_the_amount_header_carries_a_misread_currency_sign() -> None:
    items = read_invoice().mapped.lineItems
    descriptions = [cell.rawText for item in items for cell in item.cells if cell.type == "ITEM"]
    assert descriptions == [
        "Cloud Consulting Services",
        "Data Engineering Support",
        "Annual Support & Maintenance",
    ]
    totals = [cell.rawText for item in items for cell in item.cells if cell.type == "PRICE"]
    assert totals == ["50,000.00", "30,000.00", "20,000.00"]


def test_the_tax_id_under_bill_to_belongs_to_the_customer_not_the_vendor() -> None:
    fields = printed(read_invoice())
    assert fields[FieldKey.CUSTOMER_GSTIN] == ["27AAACC1234F1Z5"]
    assert FieldKey.VENDOR_GSTIN not in fields


def test_the_reading_has_no_conflicting_or_missing_core_field_warning() -> None:
    warnings = read_invoice().mapped.warnings
    assert not [w for w in warnings if w.startswith("No value was found")]
    assert not [w for w in warnings if w.startswith("Several different values")]


@pytest.mark.parametrize(
    "text",
    ["15-Dec-2026", "15 Dec 2026", "15/Dec/2026", "Dec 15, 2026", "15-December-2026"],
)
def test_dates_with_a_month_name_are_accepted_in_every_common_separator(text: str) -> None:
    assert accepts(ValueKind.DATE, text)


@pytest.mark.parametrize("text", ["Dec-2026", "15-Dec", "Pune-411001", "29-AAA-2026"])
def test_text_that_only_looks_a_little_like_a_date_is_not_one(text: str) -> None:
    assert not accepts(ValueKind.DATE, text)


@pytest.mark.parametrize("header", ["Amount (R)", "Amount ()", "Amount (INR)", "Amount (Rs)"])
def test_a_currency_sign_in_an_amount_header_does_not_hide_the_column(header: str) -> None:
    assert _column_kind(header) == "PRICE"


@pytest.mark.parametrize("header", ["Description", "Item", "Notes (R)", "Return"])
def test_ordinary_words_are_not_turned_into_an_amount_column(header: str) -> None:
    assert _column_kind(header) != "PRICE"
