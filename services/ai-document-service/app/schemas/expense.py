"""`ExpenseResult` (contracts §9): provider output mapped to InvoiceOps field keys.

`confidence` and geometry are provider values copied verbatim, or null. Never estimated.
"""

from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field

from app.schemas.field_keys import FieldKey


class ProviderMode(StrEnum):
    LIVE = "LIVE"
    DEMO = "DEMO"
    LOCAL = "LOCAL"  # in-memory local pipeline, no AWS (docs/31)


class FieldOrigin(StrEnum):
    """How a value was obtained. A text-layer value is exact; an OCR value is recognised."""

    TEXT_LAYER = "TEXT_LAYER"
    OCR = "OCR"


class BoundingBox(BaseModel):
    """Normalised to the page (0-1), as returned by the provider."""

    left: float
    top: float
    width: float
    height: float


class Point(BaseModel):
    x: float
    y: float


class ExpenseField(BaseModel):
    ref: str
    fieldKey: FieldKey | None = None
    label: str | None = None
    rawText: str
    type: str
    page: int = Field(ge=1)
    bbox: BoundingBox | None = None
    polygon: list[Point] | None = None
    confidence: float | None = Field(default=None, ge=0, le=100)
    currency: str | None = None
    origin: FieldOrigin | None = None  # set by the local pipeline only


class LineCell(BaseModel):
    ref: str
    type: str
    rawText: str
    page: int = Field(ge=1)
    bbox: BoundingBox | None = None
    confidence: float | None = Field(default=None, ge=0, le=100)
    origin: FieldOrigin | None = None  # set by the local pipeline only


class LineItem(BaseModel):
    lineNo: int = Field(ge=1)
    cells: list[LineCell]


class ExpenseResult(BaseModel):
    providerMode: ProviderMode
    pageCount: int = Field(ge=0)
    fields: list[ExpenseField]
    lineItems: list[LineItem]
    warnings: list[str]
    rawPages: list[dict[str, Any]]
