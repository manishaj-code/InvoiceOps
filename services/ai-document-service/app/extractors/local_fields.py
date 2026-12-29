"""Maps the text of a digital PDF to invoice fields, deterministically (docs/31).

Rules only, no model: a printed label is paired with the value next to it, the pair is accepted
when the value has the shape the field needs, and nothing is invented. A value outside a pair
is never promoted to a field except the vendor name (the largest header text) and a vendor
e-mail. Every field cites the exact text and box it came from, has no confidence (PDF text is
exact, not recognised) and is marked `origin=TEXT_LAYER`.
"""

import re
from collections import defaultdict
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, field

from app.extractors.field_rules import RATE_KEY_FOR_AMOUNT, rate_in_label, resolve_field_key
from app.extractors.local_address import address_lines, joined, printed_text
from app.extractors.local_labels import (
    KEY_KIND,
    TAX_LABEL,
    TITLE_WORDS,
    ValueKind,
    accepts,
    looks_like_amount,
    match_rule,
    normalise_label,
    printed_currency,
)
from app.extractors.local_layout import split_merged_label, starts_with_label, wrapped_date
from app.extractors.local_ship_to import find_ship_to
from app.extractors.pdf_words import PageText, Segment
from app.schemas.expense import BoundingBox, ExpenseField, FieldOrigin
from app.schemas.field_keys import FieldKey

ADDRESS = "ADDRESS_BLOCK"
LABELLED = "LABELLED_VALUE"
HEADER_TEXT = "HEADER_TEXT"

# A label's value may sit directly below it within this many font sizes.
_BELOW_REACH = 2.0
# Header text only: the vendor name is looked for in the top part of the first page.
_HEADER_SHARE = 0.4
_SAME_LINE = 0.5  # a text this share of its size below a line's top is still on that line
_SAME_SIZE = 0.05  # texts within this share of the largest size count as equally large
_MIN_TABLE_COLUMNS = 3  # a line with this many columns is a table header, not an address
_BLOCK_FALLBACK = 10  # block height in font sizes when no table header follows "Bill To"
_PROBE = "0.00"  # a stand-in value so label rules that look at the value can answer
_EMAIL = re.compile(r"^[\w.+-]+@[\w-]+(\.[\w-]+)+$")

# Fields the document should state once; several different readings are flagged.
_SINGLE = (
    FieldKey.INVOICE_NUMBER,
    FieldKey.INVOICE_DATE,
    FieldKey.INVOICE_DUE_DATE,
    FieldKey.INVOICE_CURRENCY,
    FieldKey.VENDOR_NAME,
    FieldKey.CUSTOMER_NAME,
    FieldKey.AMOUNT_SUBTOTAL,
    FieldKey.AMOUNT_TOTAL,
)
# A document with at least one of these is treated as an invoice for header-text guesses.
_ANCHORS = frozenset({FieldKey.INVOICE_NUMBER, FieldKey.INVOICE_DATE, FieldKey.AMOUNT_TOTAL})
_NAME_KEYS = frozenset({FieldKey.VENDOR_NAME, FieldKey.CUSTOMER_NAME})
_RUN_TOGETHER_MIN_CHARS = 10  # shorter texts are plausibly one word
_RUN_TOGETHER_MIN_JOINTS = 2  # lower-to-upper changes such as "AcmeRetailPvt"
# A plain "Tax (8%)" names no component, so its printed rate is kept as the other-tax rate.
_RATE_KEYS = {**RATE_KEY_FOR_AMOUNT, FieldKey.AMOUNT_TAX_TOTAL: FieldKey.TAX_OTHER_RATE}
_TOTAL_DUE = "total due"  # with no separate total, the amount an invoice asks for is its total
_EXPECTED = (
    FieldKey.VENDOR_NAME,
    FieldKey.INVOICE_NUMBER,
    FieldKey.INVOICE_DATE,
    FieldKey.AMOUNT_TOTAL,
)


@dataclass(frozen=True)
class MappedFields:
    fields: list[ExpenseField]
    warnings: list[str]


@dataclass(frozen=True)
class _Classified:
    key: FieldKey
    kind: ValueKind
    currency: str | None


@dataclass(frozen=True)
class _Pair:
    label: Segment
    value: Segment
    classified: _Classified


@dataclass
class _Page:
    text: PageText
    block: tuple[float, float] | None = None  # vertical extent of the "Bill To" block
    used: set[tuple[int, float]] = field(default_factory=set)

    def in_block(self, segment: Segment) -> bool:
        return self.block is not None and self.block[0] < segment.top < self.block[1]

    def use(self, *segments: Segment) -> None:
        self.used.update((s.line, s.x0) for s in segments)

    def is_used(self, segment: Segment) -> bool:
        return (segment.line, segment.x0) in self.used


def _classify(label: str, receiver: bool) -> _Classified | None:
    normalised, currency = normalise_label(label)
    rule = match_rule(normalised)
    if rule:
        named = (
            FieldKey.CUSTOMER_CONTACT
            if rule.key is FieldKey.VENDOR_PHONE and receiver
            else rule.key
        )
        return _Classified(named, rule.kind, currency)
    type_name = "TAX" if TAX_LABEL.match(normalised) else "OTHER"
    key = resolve_field_key(type_name, label, _PROBE, receiver_group=receiver)
    return _Classified(key, KEY_KIND.get(key, ValueKind.TEXT), currency) if key else None


def _as_total(found: _Classified) -> _Classified:
    return _Classified(FieldKey.AMOUNT_TOTAL, found.kind, found.currency)


def _run_together(text: str) -> bool:
    """A long name with no space but several lower-to-upper changes: OCR lost its spaces."""
    joints = sum(1 for a, b in zip(text, text[1:], strict=False) if a.islower() and b.isupper())
    return (
        len(text) >= _RUN_TOGETHER_MIN_CHARS
        and " " not in text
        and joints >= _RUN_TOGETHER_MIN_JOINTS
    )


def _words_text(segment: Segment) -> str:
    return " ".join(word.text for word in segment.words)


def _starts_with_colon(segment: Segment) -> bool:
    """A value the OCR engine read apart from its label, keeping the colon: ": 29-Dec-2026"."""
    return len(segment.words) > 1 and segment.words[0].text == ":"


def _customer_block(page: PageText) -> tuple[float, float] | None:
    columns: dict[int, int] = defaultdict(int)
    for segment in page.segments:
        if not _starts_with_colon(segment):  # a split-off value is not a table column
            columns[segment.line] += 1
    for segment in page.segments:
        normalised, _ = normalise_label(segment.text.rstrip(":"))
        rule = match_rule(normalised)
        if rule and rule.key is FieldKey.CUSTOMER_NAME:
            headers = [
                s.top
                for s in page.segments
                if s.line > segment.line and columns[s.line] >= _MIN_TABLE_COLUMNS
            ]
            return segment.top, min(headers, default=segment.top + _BLOCK_FALLBACK * segment.size)
    return None


def _is_labelled(segment: Segment) -> bool:
    """Text such as "Inv No: A-1" is a label with its value, not a value for another label."""
    if _starts_with_colon(segment):
        return False  # its label is the neighbouring text, not part of this segment
    colon = next((i for i, w in enumerate(segment.words) if w.text.endswith(":")), None)
    return colon is not None and colon + 1 < len(segment.words)


def _value_beside(label: Segment, page: _Page, kind: ValueKind) -> Segment | None:
    """The next column on the label's line, else (not for amounts) the text just below it."""
    segments = page.text.segments
    same_line = [
        s for s in segments if s.line == label.line and s.x0 >= label.x1 and s is not label
    ]
    if same_line:
        first = same_line[0]
        value = first.part(1) if _starts_with_colon(first) else first
        if kind is ValueKind.DATE and not page.is_used(first):
            wrapped = wrapped_date(value, segments)
            if wrapped:
                page.use(wrapped[1])
                return wrapped[0]
        if accepts(kind, value.text) and not page.is_used(first) and not _is_labelled(first):
            return value
    if kind is ValueKind.AMOUNT:
        return None  # a label above an amount is usually a table header
    below = [
        s
        for s in segments
        if s.line > label.line
        and 0 <= s.top - label.bottom <= _BELOW_REACH * label.size
        and s.x0 <= label.x1
        and s.x1 >= label.x0
        and not page.is_used(s)
        and not _is_labelled(s)
    ]
    below.sort(key=lambda s: (s.top, abs(s.x0 - label.x0)))
    return below[0] if below and accepts(kind, below[0].text) else None


def _pairs(page: _Page) -> Iterator[_Pair]:
    for segment in page.text.segments:
        if page.is_used(segment):
            continue
        receiver = page.in_block(segment)
        words = segment.words
        colon = next((i for i, w in enumerate(words) if w.text.endswith(":")), None)
        if colon is not None and colon + 1 < len(words):
            label = segment.part(0, colon + 1)
            value = segment.part(colon + 1)
            found = _classify(_words_text(label).rstrip(":"), receiver)
            if found and accepts(found.kind, value.text):
                yield _Pair(label, value, found)
            continue  # a "Label: value" line is never a bare label, whatever its value was
        label_only = segment.text.rstrip(":")
        found = _classify(label_only, receiver)
        if found:
            beside = _value_beside(segment, page, found.kind)
            if beside:
                yield _Pair(segment, beside, found)
                continue
        merged = split_merged_label(segment)
        if merged:
            label, value, rule = merged
            yield _Pair(label, value, _Classified(rule.key, rule.kind, None))
            continue
        if len(words) > 1 and looks_like_amount(words[-1].text):
            label = segment.part(0, -1)
            found = _classify(label.text, receiver)
            if found and found.kind is ValueKind.AMOUNT:
                yield _Pair(label, segment.part(-1), found)


def segment_box(segment: Segment, page: PageText) -> BoundingBox:
    """The exact box of the words, normalised to the page (0-1)."""

    def unit(value: float) -> float:
        return min(1.0, max(0.0, value))

    return BoundingBox(
        left=unit(segment.x0 / page.width),
        top=unit(segment.top / page.height),
        width=unit((segment.x1 - segment.x0) / page.width),
        height=unit((segment.bottom - segment.top) / page.height),
    )


class _Builder:
    def __init__(self) -> None:
        self.fields: list[ExpenseField] = []
        self._counts: dict[int, int] = defaultdict(int)

    def add(
        self,
        page: PageText,
        key: FieldKey,
        value: Segment,
        label: str | None,
        kind: str,
        currency: str | None = None,
        box: Segment | None = None,
        text: str | None = None,
    ) -> str:
        self._counts[page.number] += 1
        ref = f"p{page.number}-f{self._counts[page.number]}"
        self.fields.append(
            ExpenseField(
                ref=ref,
                fieldKey=key,
                label=label,
                rawText=text if text is not None else value.text,
                type=kind,
                page=page.number,
                bbox=segment_box(box or value, page),
                confidence=value.confidence,
                currency=currency,
                origin=value.origin,
            )
        )
        return ref

    def add_rate(
        self, page: PageText, key: FieldKey, base_ref: str, rate: str, label: str, box: Segment
    ) -> None:
        self.fields.append(
            ExpenseField(
                ref=f"{base_ref}-rate",
                fieldKey=key,
                label=label,
                rawText=rate,
                type=LABELLED,
                page=page.number,
                bbox=segment_box(box, page),
                confidence=box.confidence,
                origin=box.origin,
            )
        )


def _add_pair(builder: _Builder, page: PageText, pair: _Pair) -> None:
    found = pair.classified
    label = pair.label.text.rstrip(":")
    currency = None
    if found.kind is ValueKind.AMOUNT:
        currency = found.currency or printed_currency(pair.value.text)
    ref = builder.add(page, found.key, pair.value, label, LABELLED, currency)
    rate_key = _RATE_KEYS.get(found.key)
    rate = rate_in_label(label) if rate_key else None
    if rate_key and rate:  # "CGST 9%": the rate is printed in the label, so cite the label
        builder.add_rate(page, rate_key, ref, rate, label, pair.label)


def _header_text(
    page: _Page, taken: set[FieldKey], warnings: list[str]
) -> Iterator[tuple[FieldKey, Segment]]:
    """Vendor name and e-mail from the top of the first page, when no label named them."""
    text = page.text
    limit = _HEADER_SHARE * text.height
    if page.block:  # the vendor is named above the "Bill To" block, never among the table rows
        limit = min(limit, page.block[0])
    top = [
        s
        for s in text.segments
        # Text on the "Bill To" line itself (a vendor column beside it) still counts as above it.
        if s.top < limit + _SAME_LINE * s.size and not page.is_used(s) and not page.in_block(s)
    ]
    if FieldKey.VENDOR_NAME not in taken:
        names = [
            s
            for s in top
            if len(s.text) >= 3
            and sum(c.isalpha() for c in s.text) >= 3
            and not TITLE_WORDS.fullmatch(s.text.strip())
            and "@" not in s.text
            and not looks_like_amount(s.text)
            and not accepts(ValueKind.DATE, s.text)
            and not starts_with_label(s)
        ]
        if names:
            biggest = max(s.size for s in names)
            largest = [s for s in names if biggest - s.size <= _SAME_SIZE * biggest]
            if len({s.text for s in largest}) > 1:
                warnings.append(
                    "Several texts at the top of page 1 are equally large; the first was taken "
                    "as the vendor name"
                )
            yield FieldKey.VENDOR_NAME, largest[0]
    if FieldKey.VENDOR_EMAIL not in taken:
        for segment in top:
            email = next((w for w in segment.words if _EMAIL.match(w.text.strip(".,;"))), None)
            if email:
                yield (
                    FieldKey.VENDOR_EMAIL,
                    segment.part(segment.words.index(email), segment.words.index(email) + 1),
                )
                break


_ADDRESS_OF = {
    FieldKey.VENDOR_NAME: FieldKey.VENDOR_ADDRESS,
    FieldKey.CUSTOMER_NAME: FieldKey.CUSTOMER_ADDRESS,
}


def _add_addresses(builder: _Builder, anchors: dict[FieldKey, tuple[_Page, Segment]]) -> None:
    """The lines printed directly under the vendor name and the Bill To name."""
    for name_key, (page, anchor) in anchors.items():

        def not_address(segment: Segment, page: _Page = page) -> bool:
            return (
                page.is_used(segment)
                or _is_labelled(segment)
                or _classify(segment.text.rstrip(":"), False) is not None
                or "@" in segment.text
            )

        lines = address_lines(page.text.segments, anchor, not_address)
        if lines:
            page.use(*lines)
            builder.add(
                page.text,
                _ADDRESS_OF[name_key],
                joined(lines),
                None,
                ADDRESS,
                text=printed_text(lines),
            )


def _add_ship_to(builder: _Builder, states: Sequence[_Page]) -> None:
    """Read before the label pairs, so the block is not taken for the Bill To address."""
    for state in states:
        found = find_ship_to(
            state.text, lambda s: _classify(s.text.rstrip(":"), False) is not None or "@" in s.text
        )
        if found:
            state.use(found.label, *found.lines)
            builder.add(
                state.text,
                FieldKey.CUSTOMER_SHIP_TO_ADDRESS,
                joined(found.lines),
                found.label.text.rstrip(":"),
                ADDRESS,
                text=printed_text(found.lines),
            )
            return


def map_fields(
    pages: Sequence[PageText], item_cells: frozenset[tuple[int, int, float]] = frozenset()
) -> MappedFields:
    """`item_cells` are the (page, line, x0) of line-item rows, which no header field reads."""
    builder = _Builder()
    warnings: list[str] = []
    states = [_Page(page, block=_customer_block(page)) for page in pages]
    for state in states:
        state.used.update((line, x0) for page, line, x0 in item_cells if page == state.text.number)

    total_due: list[tuple[PageText, _Pair]] = []
    anchors: dict[FieldKey, tuple[_Page, Segment]] = {}  # names an address may be printed under
    _add_ship_to(builder, states)
    for state in states:
        for pair in _pairs(state):
            state.use(pair.label, pair.value)
            _add_pair(builder, state.text, pair)
            if pair.classified.key in _NAME_KEYS:
                anchors.setdefault(pair.classified.key, (state, pair.value))
            if normalise_label(pair.label.text.rstrip(":"))[0] == _TOTAL_DUE:
                total_due.append((state.text, pair))
    if not any(f.fieldKey is FieldKey.AMOUNT_TOTAL for f in builder.fields):
        for page, pair in total_due:
            _add_pair(builder, page, _Pair(pair.label, pair.value, _as_total(pair.classified)))

    taken = {f.fieldKey for f in builder.fields if f.fieldKey}
    # Header text is only trusted on a page that already shows invoice fields: on any other
    # document the largest text is not a vendor.
    looks_like_invoice = bool(taken & _ANCHORS)
    if states and looks_like_invoice:
        first = states[0]
        for key, segment in _header_text(first, taken, warnings):
            builder.add(first.text, key, segment, None, HEADER_TEXT)
            if key is FieldKey.VENDOR_NAME:
                anchors.setdefault(key, (first, segment))
    _add_addresses(builder, anchors)

    by_key: dict[FieldKey, list[ExpenseField]] = defaultdict(list)
    for item in builder.fields:
        if item.fieldKey:
            by_key[item.fieldKey].append(item)
    for item in builder.fields:
        if (
            item.origin is FieldOrigin.OCR
            and item.fieldKey in _NAME_KEYS
            and _run_together(item.rawText)
        ):
            warnings.append(
                f"{item.fieldKey.value} ({item.ref}) was read without spaces; check its spelling"
            )
    for key in _SINGLE:
        readings = {" ".join(f.rawText.split()) for f in by_key[key]}
        if len(readings) > 1:
            refs = ", ".join(f.ref for f in by_key[key])
            warnings.append(f"Several different values were found for {key.value} ({refs})")
    for key in _EXPECTED:
        if not by_key[key]:
            warnings.append(f"No value was found for {key.value}")
    return MappedFields(builder.fields, warnings)
