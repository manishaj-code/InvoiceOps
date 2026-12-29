"""Label dictionary and value checks of the local field mapper (docs/31).

A printed label such as "Invoice No:" is matched, after normalisation, against anchored
patterns; a value is accepted only if it has the shape the field needs. Anything else stays
unmapped: the mapper never guesses. Labels it does not know are passed to the shared Textract
label rules in `field_rules.py` (tax components, GSTIN, shipping, discount, currency).
"""

import re
from dataclasses import dataclass
from enum import StrEnum

from app.schemas.field_keys import FieldKey


class ValueKind(StrEnum):
    AMOUNT = "amount"
    DATE = "date"
    PHONE = "phone"
    IDENT = "ident"  # an identifier: has a digit, few words
    TEXT = "text"
    CURRENCY = "currency"


# Common ISO 4217 codes. A code outside this set is left alone rather than guessed.
ISO_CURRENCIES = frozenset(
    "USD EUR GBP INR AUD CAD SGD AED JPY CNY CHF NZD ZAR SEK NOK DKK HKD MYR THB PHP IDR KRW "
    "BRL MXN SAR QAR KWD BHD OMR PKR BDT LKR NPR".split()
)

_CODE = "|".join(sorted(ISO_CURRENCIES))
_CURRENCY_NOISE = re.compile(rf"(?<![A-Za-z])(?:{_CODE}|Rs\.?)(?![A-Za-z])|[$€£₹]")
_AMOUNT = re.compile(r"[(\-+]?\s*\d(?:[\d,.\s]*\d)?\s*\)?")
_PHONE = re.compile(r"\+?[\d()\-. ]{7,24}")
_MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
_DATES = (
    re.compile(r"\d{4}[-/.]\d{1,2}[-/.]\d{1,2}"),
    re.compile(r"\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}"),
    re.compile(r"\d{1,2}[ -]?[A-Za-z]{3,9}\.?,? ?\d{2,4}"),
    # Day, month name and four-digit year with a separator on each side: 15-Dec-2026, 15/Dec/2026.
    re.compile(rf"\b\d{{1,2}}[-/. ]{_MONTH}\.?[-/. ,]{{1,2}}\d{{4}}\b", re.IGNORECASE),
    re.compile(r"[A-Za-z]{3,9}\.? \d{1,2},? \d{4}"),
)

_MAX_AMOUNT_CHARS = 24
_MAX_IDENT_CHARS = 40
_MAX_IDENT_WORDS = 3
_MAX_TEXT_CHARS = 120


@dataclass(frozen=True)
class LabelRule:
    pattern: re.Pattern[str]
    key: FieldKey
    kind: ValueKind


def _optional_spaces(pattern: str) -> str:
    """OCR often drops the space between words, so "inv no" must also match "invno"."""
    return pattern.replace(" ", " ?")


def _rule(pattern: str, key: FieldKey, kind: ValueKind) -> LabelRule:
    return LabelRule(re.compile(_optional_spaces(pattern)), key, kind)


# Patterns are matched against the whole normalised label (lower case, no punctuation).
LABEL_RULES: tuple[LabelRule, ...] = (
    _rule(
        r"(tax )?invoice (no|num|number|id|#)|inv (no|num|number|#)|bill (no|number)"
        r"|document (ref(erence)? )?(no|number)",
        FieldKey.INVOICE_NUMBER,
        ValueKind.IDENT,
    ),
    _rule(
        r"invoice date|inv date|date of (issue|invoice)|issue date|bill date|date",
        FieldKey.INVOICE_DATE,
        ValueKind.DATE,
    ),
    _rule(
        r"due date|date due|payment due( date)?|due on|due by|pay by|last payment date",
        FieldKey.INVOICE_DUE_DATE,
        ValueKind.DATE,
    ),
    _rule(
        r"payment terms|terms of payment|terms",
        FieldKey.INVOICE_PAYMENT_TERMS,
        ValueKind.TEXT,
    ),
    _rule(
        r"po( no| number| #)?|po ref(erence)?|purchase order( no| number| #)?"
        r"|order ref(erence)?( no| number)?",
        FieldKey.INVOICE_PO_NUMBER,
        ValueKind.IDENT,
    ),
    _rule(r"currency( code)?", FieldKey.INVOICE_CURRENCY, ValueKind.CURRENCY),
    _rule(
        r"sub ?total|net (total|amount)|total before tax|amount before tax",
        FieldKey.AMOUNT_SUBTOTAL,
        ValueKind.AMOUNT,
    ),
    _rule(
        r"taxable (value|amount)|total taxable( value| amount)?",
        FieldKey.AMOUNT_TAXABLE,
        ValueKind.AMOUNT,
    ),
    _rule(
        r"(grand )?total( amount| payable| invoice value| invoice amount)?"
        r"|invoice total|total invoice (value|amount)",
        FieldKey.AMOUNT_TOTAL,
        ValueKind.AMOUNT,
    ),
    _rule(
        r"(amount|balance|total) due|due amount|amount payable|balance( payable)?",
        FieldKey.AMOUNT_BALANCE_DUE,
        ValueKind.AMOUNT,
    ),
    _rule(
        r"amount paid|paid amount|payments? (received|made)",
        FieldKey.AMOUNT_PAID,
        ValueKind.AMOUNT,
    ),
    _rule(
        r"vendor( name)?|supplier( name)?|seller|from|billed by|sold by|issued by|merchant( name)?",
        FieldKey.VENDOR_NAME,
        ValueKind.TEXT,
    ),
    _rule(
        r"phone( no| number)?|tel(ephone)?( no| number)?|mobile( no)?",
        FieldKey.VENDOR_PHONE,
        ValueKind.PHONE,
    ),
    _rule(
        r"bill(ed)? to|sold to|customer( name)?|buyer|invoice to|client",
        FieldKey.CUSTOMER_NAME,
        ValueKind.TEXT,
    ),
)

# "Sales Tax 8.25%", "Total Tax", "GST 18%": a tax total, refined by the shared label rules.
TAX_LABEL = re.compile(
    _optional_spaces(r"(total |sales |service )*(tax|taxes|gst|vat|cgst|sgst|igst)\b")
)

# Words that name the document, not the vendor.
TITLE_WORDS = re.compile(
    r"(tax |proforma |commercial |credit |debit )?(invoice|receipt|note|bill|statement)"
    r"|original( for recipient)?|duplicate|copy",
    re.IGNORECASE,
)

KEY_KIND: dict[FieldKey, ValueKind] = {
    FieldKey.VENDOR_GSTIN: ValueKind.IDENT,
    FieldKey.CUSTOMER_GSTIN: ValueKind.IDENT,
    FieldKey.VENDOR_TAX_REG_NO: ValueKind.IDENT,
    FieldKey.CUSTOMER_TAX_ID: ValueKind.IDENT,
    FieldKey.INVOICE_CURRENCY: ValueKind.CURRENCY,
    FieldKey.AMOUNT_DISCOUNT: ValueKind.AMOUNT,
    FieldKey.AMOUNT_SHIPPING: ValueKind.AMOUNT,
    FieldKey.AMOUNT_TAX_TOTAL: ValueKind.AMOUNT,
    FieldKey.TAX_CGST: ValueKind.AMOUNT,
    FieldKey.TAX_SGST: ValueKind.AMOUNT,
    FieldKey.TAX_IGST: ValueKind.AMOUNT,
    FieldKey.TAX_VAT: ValueKind.AMOUNT,
    FieldKey.TAX_OTHER: ValueKind.AMOUNT,
}


# A currency sign at the end of a label, as in "Amount (₹)". OCR often drops the rupee sign or
# reads it as "R", leaving "()" or "(R)"; none of these changes what the label means.
_TRAILING_SIGN = re.compile(r"\(\s*(?:rs?\.?|₹)?\s*\)$", re.IGNORECASE)


def normalise_label(text: str) -> tuple[str, str | None]:
    """Lower-case label words without punctuation, and a currency code printed in the label.

    "Total INR:" gives ("total", "INR"); "P.O. No." gives ("po no", None); "Amount (R)" gives
    ("amount", None).
    """
    text = _TRAILING_SIGN.sub("", text.strip().rstrip(":").rstrip())
    cleaned = re.sub(r"[^\w#% ]", " ", text.replace(".", ""))
    tokens = cleaned.split()
    currency = None
    if len(tokens) > 1 and tokens[-1].upper() in ISO_CURRENCIES and tokens[-1].isupper():
        currency = tokens.pop().upper()
    return " ".join(token.lower() for token in tokens), currency


def match_rule(normalised: str) -> LabelRule | None:
    return next((rule for rule in LABEL_RULES if rule.pattern.fullmatch(normalised)), None)


def printed_currency(text: str) -> str | None:
    """An ISO currency code printed in the text, or None (symbols are ambiguous)."""
    match = re.search(rf"(?<![A-Za-z])({_CODE})(?![A-Za-z])", text)
    return match.group(1) if match else None


def looks_like_amount(text: str) -> bool:
    rest = _CURRENCY_NOISE.sub("", text).strip()
    return 0 < len(rest) <= _MAX_AMOUNT_CHARS and _AMOUNT.fullmatch(rest) is not None


def accepts(kind: ValueKind, text: str) -> bool:
    """Whether printed text has the shape a field of this kind needs."""
    value = text.strip()
    if not value:
        return False
    if kind is ValueKind.AMOUNT:
        return looks_like_amount(value)
    if kind is ValueKind.DATE:
        return len(value) <= 32 and any(pattern.search(value) for pattern in _DATES)
    if kind is ValueKind.PHONE:
        return _PHONE.fullmatch(value) is not None and sum(c.isdigit() for c in value) >= 7
    if kind is ValueKind.CURRENCY:
        return value.upper() in ISO_CURRENCIES
    if kind is ValueKind.IDENT:
        return (
            len(value) <= _MAX_IDENT_CHARS
            and len(value.split()) <= _MAX_IDENT_WORDS
            and any(char.isdigit() for char in value)
        )
    return len(value) >= 2 and len(value) <= _MAX_TEXT_CHARS and not looks_like_amount(value)
