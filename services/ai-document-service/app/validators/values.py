"""Deterministic readings of printed values, used to check what a model claims.

A function returns every reading the text supports; an empty result means "not supported".
"""

import re
from datetime import date
from decimal import Decimal, InvalidOperation

_NUMBER = re.compile(r"\d[\d.,]*")
_EUROPEAN = re.compile(r"^\d{1,3}(\.\d{3})*,\d{1,2}$")
_PLAIN = re.compile(r"^-?\d+(\.\d+)?$")

_MONTHS = {m: i for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split(), 1)}
_ISO_DATE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
_DAY_MONTH = re.compile(r"\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})\.?,?[\s-]+(\d{4})\b")
_MONTH_DAY = re.compile(r"\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b")
_NUMERIC_DATE = re.compile(r"\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b")

_CODES = ("USD", "EUR", "GBP", "INR", "AED", "AUD", "CAD", "SGD", "JPY", "CHF")
_SYMBOLS = {"₹": "INR", "€": "EUR", "£": "GBP"}
_DOLLAR_CODES = frozenset({"USD", "AUD", "CAD", "SGD"})


def plain_decimal(value: str) -> Decimal | None:
    """A normalised number must be digits with an optional sign and decimal point."""
    if not _PLAIN.match(value):
        return None
    try:
        return Decimal(value)
    except InvalidOperation:
        return None


def printed_numbers(text: str) -> set[Decimal]:
    """Absolute values of the numbers printed in `text`."""
    numbers: set[Decimal] = set()
    for match in _NUMBER.findall(text):
        token = match.rstrip(".,")
        if _EUROPEAN.match(token):
            token = token.replace(".", "").replace(",", ".")
        else:
            token = token.replace(",", "")
        try:
            numbers.add(Decimal(token))
        except InvalidOperation:
            continue
    return numbers


def date_readings(text: str, hint: str | None = None) -> set[date]:
    """All calendar dates the text can mean. A DMY/MDY hint settles numeric ambiguity."""
    readings: set[date] = set()

    def add(year: int, month: int, day: int) -> None:
        try:
            readings.add(date(year, month, day))
        except ValueError:
            pass

    for y, m, d in _ISO_DATE.findall(text):
        add(int(y), int(m), int(d))
    for d, name, y in _DAY_MONTH.findall(text):
        if month := _MONTHS.get(name[:3].lower()):
            add(int(y), month, int(d))
    for name, d, y in _MONTH_DAY.findall(text):
        if month := _MONTHS.get(name[:3].lower()):
            add(int(y), month, int(d))
    for first, second, y in _NUMERIC_DATE.findall(text):
        a, b, year = int(first), int(second), int(y)
        if hint == "DMY" and b <= 12:
            add(year, b, a)
        elif hint == "MDY" and a <= 12:
            add(year, a, b)
        else:
            add(year, b, a)
            add(year, a, b)
    return readings


def currency_readings(text: str) -> set[str]:
    """ISO codes supported by a printed code or symbol. "$" alone supports several."""
    upper = text.upper()
    found = {code for code in _CODES if re.search(rf"(?<![A-Z]){code}(?![A-Z])", upper)}
    found |= {code for symbol, code in _SYMBOLS.items() if symbol in text}
    if re.search(r"(?<![A-Z])RS\.?(?![A-Z])", upper):
        found.add("INR")
    if not found and "$" in text:
        found |= _DOLLAR_CODES
    return found


def tokens(text: str) -> list[str]:
    return re.findall(r"[^\W_]+", text.casefold())


def is_printed(value: str, source: str) -> bool:
    """True when the value only re-cases, re-spaces or drops punctuation of the source."""
    wanted = tokens(value)
    if not wanted:
        return False
    return set(wanted) <= set(tokens(source)) or "".join(wanted) in "".join(tokens(source))
