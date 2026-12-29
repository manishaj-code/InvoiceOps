"""A line item whose description is a charge word ("Freight") is a row, not a summary line.

Regression for a real upload: the row "Freight | 1 | 200.00 | 200.00" ended the line-item table
and its quantity was read as the shipping charge (1.00). A charge line below the table, with only
a label and an amount, is still a charge.
"""

from app.extractors.local_result import build_response
from app.extractors.ocr import OcrLine, to_page_text
from app.schemas.field_keys import FieldKey
from app.schemas.local import LocalEngine, LocalExtractionResponse

WIDTH = 595.0
HEIGHT = 842.0

_HEAD: list[tuple[str, float, float, float, float]] = [
    ("Zephyr Test Supplies Ltd", 50, 40, 260, 56),
    ("Invoice No:", 50, 90, 120, 102),
    ("AT-9", 140, 90, 170, 102),
    ("Description", 50, 200, 110, 212),
    ("Qty", 300, 200, 320, 212),
    ("Unit Price", 380, 200, 432, 212),
    ("Amount", 490, 200, 532, 212),
    ("Paper", 50, 224, 80, 236),
    ("2", 300, 224, 307, 236),
    ("50.00", 380, 224, 410, 236),
    ("100.00", 490, 224, 524, 236),
]


def _read(rows: list[tuple[str, float, float, float, float]]) -> LocalExtractionResponse:
    lines = [OcrLine(*row, 95.0) for row in _HEAD + rows]
    page = to_page_text(lines, 1, int(WIDTH), int(HEIGHT), WIDTH)
    engine = LocalEngine(name="test", version="0")
    return build_response([page], [], engine, "test")


def _values(response: LocalExtractionResponse, key: FieldKey) -> list[str]:
    return [f.rawText for f in response.mapped.fields if f.fieldKey is key]


def _descriptions(response: LocalExtractionResponse) -> list[str]:
    return [
        cell.rawText
        for item in response.mapped.lineItems
        for cell in item.cells
        if cell.type == "ITEM"
    ]


def test_an_item_called_freight_stays_a_line_item() -> None:
    response = _read(
        [
            ("Freight", 50, 248, 90, 260),
            ("1", 300, 248, 307, 260),
            ("200.00", 380, 248, 414, 260),
            ("200.00", 490, 248, 524, 260),
            ("Total", 380, 296, 410, 308),
            ("300.00", 490, 296, 524, 308),
        ]
    )
    assert _descriptions(response) == ["Paper", "Freight"]
    assert _values(response, FieldKey.AMOUNT_SHIPPING) == []
    assert _values(response, FieldKey.AMOUNT_TOTAL) == ["300.00"]


def test_a_freight_charge_below_the_table_is_still_the_shipping_charge() -> None:
    response = _read(
        [
            ("Freight", 380, 260, 418, 272),
            ("200.00", 490, 260, 524, 272),
            ("Total", 380, 296, 410, 308),
            ("300.00", 490, 296, 524, 308),
        ]
    )
    assert _descriptions(response) == ["Paper"]
    assert _values(response, FieldKey.AMOUNT_SHIPPING) == ["200.00"]
