"""Hand-built Textract response fragments for tests."""

from typing import Any

BOX = {"Left": 0.1, "Top": 0.2, "Width": 0.3, "Height": 0.04}


def detection(
    text: str, confidence: float | None = 98.5, *, geometry: bool = True
) -> dict[str, Any]:
    result: dict[str, Any] = {"Text": text}
    if confidence is not None:
        result["Confidence"] = confidence
    if geometry:
        result["Geometry"] = {"BoundingBox": dict(BOX), "Polygon": [{"X": 0.1, "Y": 0.2}]}
    return result


def summary(
    field_type: str,
    value: str,
    label: str | None = None,
    *,
    page: int = 1,
    group: str | None = None,
    currency: str | None = None,
) -> dict[str, Any]:
    field: dict[str, Any] = {
        "Type": {"Text": field_type},
        "ValueDetection": detection(value),
        "PageNumber": page,
    }
    if label:
        field["LabelDetection"] = detection(label, 91.0)
    if group:
        field["GroupProperties"] = [{"Id": "g1", "Types": [group]}]
    if currency:
        field["Currency"] = {"Code": currency}
    return field


def response(
    *fields: dict[str, Any], pages: int = 1, status: str = "SUCCEEDED", **extra: Any
) -> dict[str, Any]:
    return {
        "DocumentMetadata": {"Pages": pages},
        "JobStatus": status,
        "ExpenseDocuments": [{"SummaryFields": list(fields), "LineItemGroups": []}],
        **extra,
    }
