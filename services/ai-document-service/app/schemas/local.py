"""Response contract of the local extraction route (docs/31, docs/09)."""

from pydantic import BaseModel, Field

from app.schemas.expense import ExpenseResult, ProviderMode


class LocalEngine(BaseModel):
    name: str
    version: str
    ocr: str | None = None  # the OCR engine, only when one read the document


class LocalExtractionResponse(BaseModel):
    providerMode: ProviderMode
    engine: LocalEngine
    complete: bool  # every page was processed
    pageCount: int = Field(ge=0)
    warnings: list[str]
    mapped: ExpenseResult
