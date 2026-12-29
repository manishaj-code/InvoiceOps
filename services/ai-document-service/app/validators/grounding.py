"""Checks a model's answer against the extracted text it claims to come from (docs/12).

Anything that cannot be traced is removed or emptied and flagged for review; nothing is
repaired or guessed here.
"""

from dataclasses import dataclass

from app.schemas.field_keys import FieldKey
from app.schemas.normalization import (
    ModelOutput,
    NormalizedField,
    NormalizedLineItem,
    NormalizeRequest,
    TaxComponent,
    VendorCandidate,
)
from app.validators.values import (
    currency_readings,
    date_readings,
    is_printed,
    plain_decimal,
    printed_numbers,
)

DATE_KEYS = frozenset({FieldKey.INVOICE_DATE, FieldKey.INVOICE_DUE_DATE})
_NUMERIC_LINE_VALUES = (
    "quantity",
    "unitPrice",
    "discount",
    "taxRate",
    "taxAmount",
    "lineTotal",
)


def is_numeric_key(key: FieldKey) -> bool:
    return key.value.startswith(("amount.", "tax."))


@dataclass(frozen=True)
class _Source:
    text: str
    currency: str | None = None


class _Checker:
    def __init__(self, request: NormalizeRequest) -> None:
        result = request.result
        self.hint = request.context.dateFormatHint
        self.sources = {f.ref: _Source(f.rawText, f.currency) for f in result.fields}
        self.line_refs: dict[int, set[str]] = {}
        for line in result.lineItems:
            self.line_refs[line.lineNo] = {cell.ref for cell in line.cells}
            self.sources.update({cell.ref: _Source(cell.rawText) for cell in line.cells})
        self.warnings: list[str] = []

    def cited(self, refs: list[str]) -> list[_Source] | None:
        """The cited sources, or None when a citation is missing or invented."""
        if not refs or any(ref not in self.sources for ref in refs):
            return None
        return [self.sources[ref] for ref in refs]

    def number(self, value: str, sources: list[_Source]) -> bool:
        parsed = plain_decimal(value)
        return parsed is not None and any(abs(parsed) in printed_numbers(s.text) for s in sources)

    def field(self, entry: NormalizedField) -> NormalizedField | None:
        sources = self.cited(entry.sourceRefs)
        if sources is None:
            self.warnings.append(f"Dropped {entry.fieldKey}: its source could not be verified")
            return None

        text = " ".join(source.text for source in sources)
        update: dict[str, object] = {}
        if entry.extractedValue and not is_printed(entry.extractedValue, text):
            update["extractedValue"] = None

        value = entry.normalizedValue
        if value is None:
            return entry.model_copy(update=update)

        grounded, ambiguous = self._check_value(entry.fieldKey, value, sources, text)
        if not grounded:
            self.warnings.append(f"Dropped the value of {entry.fieldKey}: not in the source text")
            update |= {
                "normalizedValue": None,
                "reviewRequired": True,
                "note": "Value could not be verified against the source text",
            }
        elif ambiguous:
            update["reviewRequired"] = True
            update["note"] = entry.note or "The source text allows more than one reading"
        return entry.model_copy(update=update)

    def _check_value(
        self, key: FieldKey, value: str, sources: list[_Source], text: str
    ) -> tuple[bool, bool]:
        """(supported by the source, source allows other readings)."""
        if is_numeric_key(key):
            return self.number(value, sources), False
        if key in DATE_KEYS:
            readings = date_readings(text, self.hint)
            return value in {d.isoformat() for d in readings}, len(readings) > 1
        if key is FieldKey.INVOICE_CURRENCY:
            provider = {s.currency for s in sources if s.currency}
            codes = currency_readings(text) | provider
            return value in codes, value not in provider and len(codes) > 1
        return is_printed(value, text), False

    def line(self, item: NormalizedLineItem) -> NormalizedLineItem | None:
        own = self.line_refs.get(item.lineNo)
        sources = self.cited(item.sourceRefs)
        if own is None or sources is None or not set(item.sourceRefs) <= own:
            self.warnings.append(f"Dropped line {item.lineNo}: its source could not be verified")
            return None

        values = item.fields.model_dump()
        text = " ".join(source.text for source in sources)
        rejected = [
            name
            for name in _NUMERIC_LINE_VALUES
            if values[name] is not None and not self.number(values[name], sources)
        ]
        rejected += [
            name
            for name in ("description", "unit")
            if values[name] is not None and not is_printed(values[name], text)
        ]
        if not rejected:
            return item
        self.warnings.append(f"Line {item.lineNo}: dropped unverified {', '.join(rejected)}")
        cleaned = item.fields.model_copy(update=dict.fromkeys(rejected))
        return item.model_copy(update={"fields": cleaned, "reviewRequired": True})

    def tax(self, component: TaxComponent) -> TaxComponent | None:
        sources = self.cited(component.sourceRefs)
        values = [v for v in (component.rate, component.amount) if v is not None]
        if sources is None or not all(self.number(v, sources) for v in values):
            self.warnings.append("Dropped a tax component that could not be verified")
            return None
        return component

    def vendor(self, candidate: VendorCandidate | None) -> VendorCandidate | None:
        if candidate is None:
            return None
        sources = self.cited(candidate.sourceRefs)
        text = " ".join(s.text for s in sources or [])
        if not (is_printed(candidate.name, text) and is_printed(candidate.normalizedName, text)):
            self.warnings.append("Dropped the vendor suggestion: not in the source text")
            return None
        return candidate


def ground(output: ModelOutput, request: NormalizeRequest) -> ModelOutput:
    check = _Checker(request)
    fields: dict[FieldKey, NormalizedField] = {}
    for entry in output.fields:
        if entry.fieldKey not in fields and (checked := check.field(entry)):
            fields[entry.fieldKey] = checked
    lines = [line for item in output.lineItems if (line := check.line(item))]
    taxes = [component for tax in output.taxComponents if (component := check.tax(tax))]
    vendor = check.vendor(output.vendorCandidate)
    return ModelOutput(
        fields=list(fields.values()),
        lineItems=lines,
        taxComponents=taxes,
        vendorCandidate=vendor,
        warnings=[*output.warnings, *check.warnings],
    )
