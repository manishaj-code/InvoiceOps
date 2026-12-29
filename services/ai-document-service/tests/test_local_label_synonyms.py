"""Vendor wordings the local label rules recognise, and labels that must keep their meaning."""

import pytest

from app.extractors.local_labels import match_rule, normalise_label
from app.schemas.field_keys import FieldKey


def key_of(label: str) -> FieldKey | None:
    rule = match_rule(normalise_label(label)[0])
    return rule.key if rule else None


@pytest.mark.parametrize(
    ("label", "key"),
    [
        ("Inv Date:", FieldKey.INVOICE_DATE),
        ("InvDate", FieldKey.INVOICE_DATE),  # OCR dropped the space
        ("Last Payment Date", FieldKey.INVOICE_DUE_DATE),
        ("Merchant Name", FieldKey.VENDOR_NAME),
        ("Merchant", FieldKey.VENDOR_NAME),
        ("Order Reference", FieldKey.INVOICE_PO_NUMBER),
        ("Order Ref. No.", FieldKey.INVOICE_PO_NUMBER),
        ("Document Ref No", FieldKey.INVOICE_NUMBER),
        ("Document Reference Number", FieldKey.INVOICE_NUMBER),
        ("Document No", FieldKey.INVOICE_NUMBER),
    ],
)
def test_vendor_wordings_are_recognised(label: str, key: FieldKey) -> None:
    assert key_of(label) is key


@pytest.mark.parametrize(
    ("label", "key"),
    [
        ("Amount Due", FieldKey.AMOUNT_BALANCE_DUE),  # not the invoice total
        ("Taxable Amount", FieldKey.AMOUNT_TAXABLE),  # not the subtotal
        ("Order Date", None),
        ("Document Ref", None),
    ],
)
def test_similar_labels_keep_their_meaning(label: str, key: FieldKey | None) -> None:
    assert key_of(label) is key
