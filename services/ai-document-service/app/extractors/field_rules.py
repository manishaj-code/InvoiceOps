"""Which fieldKey a detected summary field means: Textract type table, then label rules.

Anything not recognised stays unmapped (fieldKey null) for Bedrock to propose with evidence.
"""

import re

from app.schemas.field_keys import FieldKey

TYPE_TO_FIELD_KEY: dict[str, FieldKey] = {
    "INVOICE_RECEIPT_ID": FieldKey.INVOICE_NUMBER,
    "INVOICE_RECEIPT_DATE": FieldKey.INVOICE_DATE,
    "DUE_DATE": FieldKey.INVOICE_DUE_DATE,
    "PO_NUMBER": FieldKey.INVOICE_PO_NUMBER,
    "PAYMENT_TERMS": FieldKey.INVOICE_PAYMENT_TERMS,
    "VENDOR_NAME": FieldKey.VENDOR_NAME,
    "VENDOR_ADDRESS": FieldKey.VENDOR_ADDRESS,
    "VENDOR_PHONE": FieldKey.VENDOR_PHONE,
    "VENDOR_GST_NUMBER": FieldKey.VENDOR_GSTIN,
    "VENDOR_VAT_NUMBER": FieldKey.VENDOR_TAX_REG_NO,
    "VENDOR_ABN_NUMBER": FieldKey.VENDOR_TAX_REG_NO,
    "TAX_PAYER_ID": FieldKey.VENDOR_TAX_REG_NO,
    "RECEIVER_NAME": FieldKey.CUSTOMER_NAME,
    "RECEIVER_ADDRESS": FieldKey.CUSTOMER_ADDRESS,
    "RECEIVER_PHONE": FieldKey.CUSTOMER_CONTACT,
    "RECEIVER_GST_NUMBER": FieldKey.CUSTOMER_GSTIN,
    "RECEIVER_VAT_NUMBER": FieldKey.CUSTOMER_TAX_ID,
    "SUBTOTAL": FieldKey.AMOUNT_SUBTOTAL,
    "DISCOUNT": FieldKey.AMOUNT_DISCOUNT,
    "SHIPPING_HANDLING_CHARGE": FieldKey.AMOUNT_SHIPPING,
    "TAX": FieldKey.AMOUNT_TAX_TOTAL,
    "TOTAL": FieldKey.AMOUNT_TOTAL,
    "AMOUNT_PAID": FieldKey.AMOUNT_PAID,
    "AMOUNT_DUE": FieldKey.AMOUNT_BALANCE_DUE,
}

# Address types Textract may report inside a ship-to group.
_ADDRESS_TYPES = frozenset({"ADDRESS", "RECEIVER_ADDRESS"})

# Label rules only refine these types; a specific Textract type is never overridden.
_REFINABLE_TYPES = frozenset({"OTHER", "TAX"})

_TAX_COMPONENTS = {
    "cgst": (FieldKey.TAX_CGST, FieldKey.TAX_CGST_RATE),
    "sgst": (FieldKey.TAX_SGST, FieldKey.TAX_SGST_RATE),
    "igst": (FieldKey.TAX_IGST, FieldKey.TAX_IGST_RATE),
    "vat": (FieldKey.TAX_VAT, FieldKey.TAX_VAT_RATE),
}

_GSTIN = re.compile(r"\bgstin\b|\bgst\s*(no\b|number|reg)", re.IGNORECASE)
_TAX_REG = re.compile(r"\b(vat|tax)\s*(no\b|number|reg|id\b)", re.IGNORECASE)
_RECEIVER = re.compile(r"\b(bill(ed)?\s*to|buyer|customer|recipient|receiver)\b", re.IGNORECASE)
_TAX_LABEL = re.compile(r"\b(cgst|sgst|igst|vat)\b", re.IGNORECASE)
_SHIPPING = re.compile(r"\b(shipping|freight|delivery charges?)\b", re.IGNORECASE)
_DISCOUNT = re.compile(r"\bdiscount\b", re.IGNORECASE)
_CURRENCY = re.compile(r"^\s*currency\b", re.IGNORECASE)
_PERCENT = re.compile(r"\d+(?:\.\d+)?\s*%")
_AMOUNT = re.compile(r"^\D{0,5}\d[\d.,\s]*\D{0,4}$")

RATE_KEY_FOR_AMOUNT: dict[FieldKey, FieldKey] = dict(_TAX_COMPONENTS.values())


def resolve_field_key(
    textract_type: str,
    label: str | None,
    value: str,
    *,
    receiver_group: bool,
    vendor_group: bool = False,
    ship_to_group: bool = False,
) -> FieldKey | None:
    if ship_to_group and textract_type in _ADDRESS_TYPES:
        return FieldKey.CUSTOMER_SHIP_TO_ADDRESS
    # Textract often reports a vendor's name as a bare NAME inside a VENDOR group.
    if textract_type == "NAME" and vendor_group and not receiver_group:
        return FieldKey.VENDOR_NAME
    if label and textract_type in _REFINABLE_TYPES:
        refined = _from_label(textract_type, label, value, receiver_group)
        if refined:
            return refined
    return TYPE_TO_FIELD_KEY.get(textract_type)


def rate_in_label(label: str) -> str | None:
    """The printed percentage in a label such as "CGST 9%", exactly as written."""
    match = _PERCENT.search(label)
    return match.group(0) if match else None


def _from_label(
    textract_type: str, label: str, value: str, receiver_group: bool
) -> FieldKey | None:
    receiver = receiver_group or bool(_RECEIVER.search(label))
    if _GSTIN.search(label):
        return FieldKey.CUSTOMER_GSTIN if receiver else FieldKey.VENDOR_GSTIN
    if _TAX_REG.search(label):
        return FieldKey.CUSTOMER_TAX_ID if receiver else FieldKey.VENDOR_TAX_REG_NO

    component = _TAX_LABEL.search(label)
    if component:
        amount_key, rate_key = _TAX_COMPONENTS[component.group(1).lower()]
        if value.strip().endswith("%"):
            return rate_key
        if _AMOUNT.match(value.strip()):
            return amount_key

    if textract_type != "OTHER":
        return None
    if _CURRENCY.search(label):
        return FieldKey.INVOICE_CURRENCY
    if _AMOUNT.match(value.strip()):
        if _SHIPPING.search(label):
            return FieldKey.AMOUNT_SHIPPING
        if _DISCOUNT.search(label):
            return FieldKey.AMOUNT_DISCOUNT
    return None
