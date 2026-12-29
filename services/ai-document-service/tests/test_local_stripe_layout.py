"""Stripe-style invoice layout: label and value printed tight together, wrapped dates, the
vendor named beside the "Bill to" block. Built from scratch; nothing here is a real document."""

import pytest

from app.core.limits import LocalLimits
from app.schemas.field_keys import FieldKey
from tests.conftest import make_settings
from tests.pdf_builder import TextItem, make_pdf

pytest.importorskip("pdfplumber", reason="local extras not installed (requirements-local.txt)")

from app.extractors.pdf_text import read_pdf  # noqa: E402

LIMITS = LocalLimits.from_settings(make_settings())

STRIPE_STYLE: list[TextItem] = [
    (40, 40, 20, "Invoice"),
    (40, 100, 8, "Invoice number"),
    (98, 100, 8, "VZPX7WDV-0017"),  # a gap of about 0.5 font size: one text block, no colon
    (40, 112, 8, "Date of issue"),
    (100, 112, 8, "December 12,"),
    (100, 123, 8, "2026"),
    (40, 140, 8, "Date due"),
    (100, 140, 8, "December 12,"),
    (100, 151, 8, "2026"),
    (40, 190, 8, "OtterText LLC"),
    (40, 201, 8, "1925 Grand Ave Ste 129"),
    (250, 190, 8, "Bill to"),
    (250, 201, 8, "Trident1"),
    (40, 260, 14, "$1.99 USD due December 12, 2026"),
    (300, 400, 8, "Subtotal"),
    (480, 400, 8, "$199.00"),
    (300, 412, 8, "Total"),
    (480, 412, 8, "$1.99"),
    (300, 424, 8, "Amount due"),
    (480, 424, 8, "$1.99 USD"),
]


def values() -> dict[FieldKey, list[str]]:
    result: dict[FieldKey, list[str]] = {}
    for item in read_pdf(make_pdf([STRIPE_STYLE]), LIMITS).mapped.fields:
        assert item.fieldKey is not None
        result.setdefault(item.fieldKey, []).append(item.rawText)
    return result


def test_tight_label_and_value_are_split_into_a_pair() -> None:
    assert values()[FieldKey.INVOICE_NUMBER] == ["VZPX7WDV-0017"]


def test_date_wrapped_onto_two_lines_is_joined() -> None:
    found = values()
    assert found[FieldKey.INVOICE_DATE] == ["December 12, 2026"]
    assert found[FieldKey.INVOICE_DUE_DATE] == ["December 12, 2026"]


def test_vendor_is_the_name_beside_bill_to_not_a_label_line() -> None:
    assert values()[FieldKey.VENDOR_NAME] == ["OtterText LLC"]
