"""Contracts of `POST /internal/bedrock/normalize` (docs/12).

There is deliberately no confidence field: the model is never a source of confidence.
"""

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.expense import ExpenseResult, ProviderMode
from app.schemas.field_keys import FieldKey


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class OrgContext(_Strict):
    defaultCurrency: str | None = None
    locale: str | None = None
    dateFormatHint: str | None = None


class NormalizeRequest(_Strict):
    result: ExpenseResult
    context: OrgContext


class NormalizedField(_Strict):
    fieldKey: FieldKey
    extractedValue: str | None = None
    normalizedValue: str | None = None
    sourceRefs: list[str]
    transformation: str | None = None
    reviewRequired: bool = False
    note: str | None = None


class NormalizedLineValues(_Strict):
    description: str | None = None
    quantity: str | None = None
    unit: str | None = None
    unitPrice: str | None = None
    discount: str | None = None
    taxRate: str | None = None
    taxAmount: str | None = None
    lineTotal: str | None = None


class NormalizedLineItem(_Strict):
    lineNo: int = Field(ge=1)
    fields: NormalizedLineValues
    sourceRefs: list[str]
    reviewRequired: bool = False


class TaxComponent(_Strict):
    kind: str
    label: str
    rate: str | None = None
    amount: str | None = None
    sourceRefs: list[str]


class VendorCandidate(_Strict):
    name: str
    normalizedName: str
    sourceRefs: list[str]


class NormalizationMeta(_Strict):
    modelId: str
    region: str
    promptVersion: str
    latencyMs: int
    inputTokens: int | None = None
    outputTokens: int | None = None
    structuredOutputs: bool | None = None


class ModelOutput(_Strict):
    """What the model is asked to return."""

    fields: list[NormalizedField]
    lineItems: list[NormalizedLineItem]
    taxComponents: list[TaxComponent]
    vendorCandidate: VendorCandidate | None = None
    warnings: list[str]


class NormalizationResult(ModelOutput):
    """The grounded model output plus how it was produced."""

    meta: NormalizationMeta


class NormalizeResponse(_Strict):
    providerMode: ProviderMode
    normalization: NormalizationResult
