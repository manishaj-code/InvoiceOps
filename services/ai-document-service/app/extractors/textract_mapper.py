"""Pure mapping of `GetExpenseAnalysis` responses to `ExpenseResult` (docs/10).

Missing values stay absent or null; confidence and geometry are copied, never estimated.
"""

from typing import Any

from app.extractors.field_rules import RATE_KEY_FOR_AMOUNT, rate_in_label, resolve_field_key
from app.schemas.expense import (
    BoundingBox,
    ExpenseField,
    ExpenseResult,
    LineCell,
    LineItem,
    Point,
    ProviderMode,
)

Json = dict[str, Any]


def map_expense_pages(pages: list[Json], provider_mode: ProviderMode) -> ExpenseResult:
    """`pages` are all NextToken responses of one job, in order."""
    fields: list[ExpenseField] = []
    line_items: list[LineItem] = []
    documents = [d for page in pages for d in page.get("ExpenseDocuments", [])]

    for doc_no, document in enumerate(documents, start=1):
        for index, raw in enumerate(document.get("SummaryFields", []), start=1):
            fields.extend(_summary_field(f"d{doc_no}-s{index}", raw))

        for group_no, group in enumerate(document.get("LineItemGroups", []), start=1):
            for item_no, item in enumerate(group.get("LineItems", []), start=1):
                prefix = f"d{doc_no}-g{group_no}-l{item_no}"
                cells = [
                    cell
                    for index, raw in enumerate(item.get("LineItemExpenseFields", []), start=1)
                    if (cell := _line_cell(f"{prefix}-c{index}", raw))
                ]
                if cells:
                    line_items.append(LineItem(lineNo=len(line_items) + 1, cells=cells))

    return ExpenseResult(
        providerMode=provider_mode,
        pageCount=_page_count(pages),
        fields=fields,
        lineItems=line_items,
        warnings=warning_messages(pages),
        rawPages=pages,
    )


def warning_messages(pages: list[Json]) -> list[str]:
    messages = (
        f"{w.get('ErrorCode', 'UNKNOWN')} (pages {', '.join(map(str, w.get('Pages', [])))})"
        for page in pages
        for w in page.get("Warnings", [])
    )
    return list(dict.fromkeys(messages))


def _page_count(pages: list[Json]) -> int:
    return max((p.get("DocumentMetadata", {}).get("Pages", 0) for p in pages), default=0)


def _summary_field(ref: str, raw: Json) -> list[ExpenseField]:
    value = raw.get("ValueDetection") or {}
    text = value.get("Text")
    if not text:
        return []  # nothing was read: the field is missing, not empty or zero

    textract_type = (raw.get("Type") or {}).get("Text") or "OTHER"
    label_detection = raw.get("LabelDetection") or {}
    label = label_detection.get("Text")
    receiver = any(
        group_type.startswith("RECEIVER")
        for group in raw.get("GroupProperties", [])
        for group_type in group.get("Types", [])
    )
    vendor = any(
        group_type.startswith("VENDOR")
        for group in raw.get("GroupProperties", [])
        for group_type in group.get("Types", [])
    )
    group_types = {t for group in raw.get("GroupProperties", []) for t in group.get("Types", [])}
    field_key = resolve_field_key(
        textract_type,
        label,
        text,
        receiver_group=receiver,
        vendor_group=vendor,
        # A block printed once for both is the billing address.
        ship_to_group="RECEIVER_SHIP_TO" in group_types and "RECEIVER_BILL_TO" not in group_types,
    )
    page = raw.get("PageNumber") or 1
    result = [
        ExpenseField(
            ref=ref,
            fieldKey=field_key,
            label=label,
            rawText=text,
            type=textract_type,
            page=page,
            bbox=_bbox(value),
            polygon=_polygon(value),
            confidence=value.get("Confidence"),
            currency=(raw.get("Currency") or {}).get("Code"),
        )
    ]

    # "CGST 9%" with an amount value: the rate is printed in the label, so cite the label.
    rate_key = RATE_KEY_FOR_AMOUNT.get(field_key) if field_key else None
    rate = rate_in_label(label) if label else None
    if rate_key and rate:
        result.append(
            ExpenseField(
                ref=f"{ref}-rate",
                fieldKey=rate_key,
                label=label,
                rawText=rate,
                type=textract_type,
                page=page,
                bbox=_bbox(label_detection),
                polygon=_polygon(label_detection),
                confidence=label_detection.get("Confidence"),
            )
        )
    return result


def _line_cell(ref: str, raw: Json) -> LineCell | None:
    value = raw.get("ValueDetection") or {}
    if not value.get("Text"):
        return None
    return LineCell(
        ref=ref,
        type=(raw.get("Type") or {}).get("Text") or "OTHER",
        rawText=value["Text"],
        page=raw.get("PageNumber") or 1,
        bbox=_bbox(value),
        confidence=value.get("Confidence"),
    )


def _bbox(detection: Json) -> BoundingBox | None:
    box = (detection.get("Geometry") or {}).get("BoundingBox") or {}
    if not {"Left", "Top", "Width", "Height"} <= box.keys():
        return None
    return BoundingBox(left=box["Left"], top=box["Top"], width=box["Width"], height=box["Height"])


def _polygon(detection: Json) -> list[Point] | None:
    points = (detection.get("Geometry") or {}).get("Polygon")
    return [Point(x=p["X"], y=p["Y"]) for p in points] if points else None
