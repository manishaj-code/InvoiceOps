"""Line items of an invoice, found deterministically from a table header (docs/31).

A table is a header line of known column names (Description, Qty, Rate, Amount ...) followed by
rows whose cells sit under those columns. The table ends at a summary line (Subtotal, Tax,
Total ...) or a large vertical gap. A row's cells are cited by their own boxes, a wrapped
description by the union of its lines. Anything that does not fit a column is left out with a
warning, never guessed into a column.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass

from app.extractors.local_fields import segment_box
from app.extractors.local_labels import TAX_LABEL, looks_like_amount, match_rule, normalise_label
from app.extractors.pdf_words import PageText, Segment
from app.schemas.expense import LineCell, LineItem
from app.schemas.field_keys import FieldKey

ITEM = "ITEM"
QUANTITY = "QUANTITY"
UNIT = "UNIT"
UNIT_PRICE = "UNIT_PRICE"
DISCOUNT = "DISCOUNT"
TAX_RATE = "TAX_RATE"
TAX_AMOUNT = "TAX_AMOUNT"
PRICE = "PRICE"  # the line total
IGNORED = "IGNORED"  # a known column that is not a value we keep (serial number, HSN, code)

_NUMERIC = frozenset({QUANTITY, UNIT_PRICE, DISCOUNT, TAX_RATE, TAX_AMOUNT, PRICE})

_HEADER_RULES: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (kind, re.compile(pattern.replace(" ", " ?")))
    for kind, pattern in (
        (
            ITEM,
            r"(item )?description( of (goods|services|items))?|items?|particulars|details"
            r"|product|service|goods|(item|product) name|name of (product|service|item)",
        ),
        (UNIT_PRICE, r"unit (price|rate|cost)|rate|price|(rate|price) (per unit|each)|rate each"),
        (QUANTITY, r"qty|quantity|qnty|nos|no of units|units"),
        (UNIT, r"uom|unit|unit of measure"),
        (DISCOUNT, r"discount|disc|disc ?%|discount ?%"),
        (TAX_RATE, r"(tax|gst|vat|igst|cgst|sgst) ?(%|rate|percent)"),
        (TAX_AMOUNT, r"(tax|gst|vat|igst|cgst|sgst)( amount| amt)?"),
        (
            PRICE,
            r"amount|total|line total|net amount|total amount|extended price|net total"
            r"|line amount|total price",
        ),
        (
            IGNORED,
            r"sr( no)?|s no|sl( no)?|no|#|sno|hsn( sac)?|sac|(item |product )?code|sku|part no",
        ),
    )
)
# Lines that end a table: totals and the usual extra charges.
_SUMMARY = re.compile(r"discount|shipping|freight|round(ing)? ?off|rounding|adjustment|handling")
_SUMMARY_KEYS = frozenset(
    {
        FieldKey.AMOUNT_SUBTOTAL,
        FieldKey.AMOUNT_TAXABLE,
        FieldKey.AMOUNT_TOTAL,
        FieldKey.AMOUNT_BALANCE_DUE,
        FieldKey.AMOUNT_PAID,
    }
)
_ROW_GAP = 3.5  # a vertical gap above this many font sizes ends the table
_WRAP_GAP = 1.6  # a text-only line this close under a row continues its description
_NEAR = 1.5  # a cell this many font sizes from a column (and not over it) still belongs to it
# A right-aligned number can sit well past its narrow header, closer to the next column than to
# its own. When two cells compete for one column, the loser may move to a free numeric column
# this many font sizes away.
_DISPLACED_REACH = 4.0


@dataclass(frozen=True)
class Column:
    kind: str
    header: Segment
    left: float  # the horizontal extent the column's cells may occupy
    right: float


@dataclass(frozen=True)
class TableResult:
    items: list[LineItem]
    warnings: list[str]
    # (page, line, x0) of the texts in item rows: they are not labels or header values.
    item_cells: frozenset[tuple[int, int, float]]


def _column_kind(text: str) -> str | None:
    normalised, _ = normalise_label(text)
    return next((kind for kind, pattern in _HEADER_RULES if pattern.fullmatch(normalised)), None)


def _is_header(columns: list[Column]) -> bool:
    kinds = {c.kind for c in columns}
    return PRICE in kinds and bool(kinds & {ITEM, QUANTITY, UNIT_PRICE})


def _columns(line: list[Segment]) -> list[Column]:
    known = [(s, _column_kind(s.text)) for s in sorted(line, key=lambda s: s.x0)]
    found = [(s, k) for s, k in known if k]
    columns: list[Column] = []
    for index, (segment, kind) in enumerate(found):
        following = found[index + 1][0].x0 if index + 1 < len(found) else segment.x1
        # Descriptions run to the next header; numbers sit under their own header.
        right = following - 1 if kind == ITEM and following > segment.x1 else segment.x1
        columns.append(Column(kind, segment, segment.x0, right))
    return columns if _is_header(columns) else []


def _overlap(segment: Segment, column: Column) -> float:
    return min(segment.x1, column.right) - max(segment.x0, column.left)


def _column_of(segment: Segment, columns: list[Column]) -> Column | None:
    best = max(columns, key=lambda c: _overlap(segment, c))
    if _overlap(segment, best) > 0:
        return best
    nearest = min(columns, key=lambda c: -_overlap(segment, c))
    return nearest if -_overlap(segment, nearest) <= _NEAR * segment.size else None


def _is_item_row(cells: dict[str, Segment], columns: list[Column]) -> bool:
    """Whether the line fills the quantity and unit price columns the table has, and the amount."""
    counted = {c.kind for c in columns} & {QUANTITY, UNIT_PRICE}
    return bool(counted) and counted | {PRICE} <= cells.keys()


def _ends_table(line: list[Segment], columns: list[Column]) -> bool:
    first = line[0]
    texts = [first.text.rstrip(":")]
    if len(first.words) > 1 and looks_like_amount(first.words[-1].text):
        texts.append(" ".join(w.text for w in first.words[:-1]))  # "Total USD 1,200.00"
    for text in texts:
        normalised, _ = normalise_label(text)
        rule = match_rule(normalised)
        if (rule and rule.key in _SUMMARY_KEYS) or TAX_LABEL.match(normalised):
            return True
        # An item may be called "Freight" or "Handling"; a charge line has only its amount.
        if _SUMMARY.fullmatch(normalised) and not _is_item_row(_assign(line, columns)[0], columns):
            return True
    return False


def _join(first: Segment, second: Segment) -> Segment:
    return Segment(first.page, first.line, first.words + second.words)


def _assign(line: list[Segment], columns: list[Column]) -> tuple[dict[str, Segment], int]:
    """One cell per column. Only description text may span several segments; two numbers never
    become one cell. A number that lost its column to a better-placed one moves to the nearest
    free numeric column within reach, else it is counted as left out (never merged, never guessed).
    """
    by_kind: dict[str, list[Segment]] = {}
    cells: dict[str, Segment] = {}
    displaced: list[Segment] = []  # not over or near any column, or beaten to the column
    skipped = 0
    for segment in line:
        column = _column_of(segment, columns)
        if column is None:
            displaced.append(segment)
        elif column.kind != IGNORED:
            by_kind.setdefault(column.kind, []).append(segment)
    for kind, segments in by_kind.items():
        if kind == ITEM:
            cells[kind] = _join_all(segments)
            continue
        column = next(c for c in columns if c.kind == kind)
        segments.sort(key=lambda s: -_overlap(s, column))
        cells[kind] = segments[0]
        displaced.extend(segments[1:])
    for segment in sorted(displaced, key=lambda s: s.x0):
        free = [c for c in columns if c.kind in _NUMERIC and c.kind not in cells]
        nearest = min(free, key=lambda c: -_overlap(segment, c), default=None)
        if nearest and -_overlap(segment, nearest) <= _DISPLACED_REACH * segment.size:
            cells[nearest.kind] = segment
        else:
            skipped += 1
    return cells, skipped


def _join_all(segments: list[Segment]) -> Segment:
    joined = segments[0]
    for segment in segments[1:]:
        joined = _join(joined, segment)
    return joined


class _Table:
    def __init__(self, page: PageText, columns: list[Column], numbering: int) -> None:
        self.page = page
        self.columns = columns
        self.number = numbering
        self.rows: list[dict[str, Segment]] = []
        self.bottoms: list[float] = []
        self.skipped = 0

    def add_line(self, line: list[Segment]) -> bool:
        """Takes a line into the table; False when the line ends it."""
        if _ends_table(line, self.columns):
            return False
        size = line[0].size
        if self.bottoms and min(s.top for s in line) - self.bottoms[-1] > _ROW_GAP * size:
            return False
        cells, skipped = _assign(line, self.columns)
        self.skipped += skipped
        top = min(s.top for s in line)
        bottom = max(s.bottom for s in line)
        numeric = [k for k in cells if k in _NUMERIC]
        wrapped = (
            not numeric
            and set(cells) <= {ITEM}
            and cells
            and self.rows
            and top - self.bottoms[-1] <= _WRAP_GAP * size
        )
        if wrapped:
            held = self.rows[-1][ITEM] if ITEM in self.rows[-1] else None
            self.rows[-1][ITEM] = _join(held, cells[ITEM]) if held else cells[ITEM]
            self.bottoms[-1] = bottom
        elif numeric:
            self.rows.append(cells)
            self.bottoms.append(bottom)
        return True

    def item_cells(self) -> set[tuple[int, int, float]]:
        """The texts of rows with a quantity or unit price; a bare amount line may be a charge."""
        return {
            (self.page.number, segment.line, segment.x0)
            for row in self.rows
            if row.keys() & {QUANTITY, UNIT_PRICE}
            for segment in row.values()
        }

    def items(self, first_number: int) -> list[LineItem]:
        order = {c.kind: c.header.x0 for c in self.columns}
        items: list[LineItem] = []
        for offset, row in enumerate(self.rows):
            number = first_number + offset
            cells = [
                LineCell(
                    ref=f"p{self.page.number}-r{number}-{kind.lower()}",
                    type=kind,
                    rawText=segment.text,
                    page=self.page.number,
                    bbox=segment_box(segment, self.page),
                    confidence=segment.confidence,
                    origin=segment.origin,
                )
                for kind, segment in sorted(row.items(), key=lambda kv: order[kv[0]])
            ]
            items.append(LineItem(lineNo=number, cells=cells))
        return items


def find_line_items(pages: Sequence[PageText]) -> TableResult:
    items: list[LineItem] = []
    warnings: list[str] = []
    item_cells: set[tuple[int, int, float]] = set()
    for page in pages:
        lines: dict[int, list[Segment]] = {}
        for segment in page.segments:
            lines.setdefault(segment.line, []).append(segment)
        table: _Table | None = None
        for index in sorted(lines):
            line = sorted(lines[index], key=lambda s: s.x0)
            columns = _columns(line)
            if columns:  # a header starts a new table (a repeated header on the next page too)
                table = _Table(page, columns, len(items) + 1)
                continue
            if table is not None and not table.add_line(line):
                _close(table, items, warnings, item_cells)
                table = None
        if table is not None:
            _close(table, items, warnings, item_cells)
    return TableResult(items, warnings, frozenset(item_cells))


def _close(
    table: _Table,
    items: list[LineItem],
    warnings: list[str],
    item_cells: set[tuple[int, int, float]],
) -> None:
    found = table.items(len(items) + 1)
    items.extend(found)
    item_cells.update(table.item_cells())
    if not found:
        warnings.append(
            f"A line-item table header was found on page {table.page.number} but no rows"
        )
    if table.skipped:
        warnings.append(
            f"Page {table.page.number}: {table.skipped} text(s) in the table area fit no column "
            "and were left out"
        )
