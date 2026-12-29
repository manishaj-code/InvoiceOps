"""Demo stand-in for the model: fixed rules over the same input, no AWS call.

It only reformats values that have exactly one reading, and its answer goes through the same
parsing and grounding as a real model's. Responses are labelled DEMO.
"""

import json
from decimal import Decimal
from typing import Any

from app.normalizers.model_client import ModelReply, Turn
from app.schemas.field_keys import FieldKey
from app.validators.grounding import DATE_KEYS, is_numeric_key
from app.validators.values import date_readings, printed_numbers

_CELL_VALUES = {
    "ITEM": "description",
    "QUANTITY": "quantity",
    "UNIT_PRICE": "unitPrice",
    "PRICE": "lineTotal",
}


def _only_number(text: str) -> str | None:
    numbers = printed_numbers(text)
    if len(numbers) != 1:
        return None
    value: Decimal = numbers.pop()
    return f"-{value:f}" if text.strip().startswith(("-", "(")) else f"{value:f}"


def _normalize(key: FieldKey, field: dict[str, Any], hint: str | None) -> str | None:
    text = str(field["rawText"])
    if is_numeric_key(key):
        return _only_number(text)
    if key in DATE_KEYS:
        readings = date_readings(text, hint)
        return readings.pop().isoformat() if len(readings) == 1 else None
    if key is FieldKey.INVOICE_CURRENCY:
        return field["currency"] or (text.upper() if len(text) == 3 else None)
    return " ".join(text.split())


class DemoModelClient:
    model_id = "demo-rules"
    region = "none"

    def complete(self, system: str, turns: list[Turn]) -> ModelReply:
        data = json.loads(turns[0].text)
        hint = data["context"].get("dateFormatHint")
        document = data["document"]
        fields = [
            {
                "fieldKey": f["fieldKey"],
                "extractedValue": f["rawText"],
                "normalizedValue": _normalize(FieldKey(f["fieldKey"]), f, hint),
                "sourceRefs": [f["ref"]],
            }
            for f in document["fields"]
            if f["fieldKey"]
        ]
        lines = [self._line(line) for line in document["lineItems"]]
        vendor = next((f for f in fields if f["fieldKey"] == FieldKey.VENDOR_NAME), None)
        return ModelReply(
            json.dumps(
                {
                    "fields": fields,
                    "lineItems": lines,
                    "taxComponents": [],
                    "vendorCandidate": vendor
                    and {
                        "name": vendor["extractedValue"],
                        "normalizedName": vendor["normalizedValue"],
                        "sourceRefs": vendor["sourceRefs"],
                    },
                    "warnings": [],
                }
            )
        )

    def _line(self, line: dict[str, Any]) -> dict[str, Any]:
        values: dict[str, str] = {}
        refs: list[str] = []
        for cell in line["cells"]:
            name = _CELL_VALUES.get(cell["type"])
            if not name:
                continue
            text = str(cell["rawText"])
            value = " ".join(text.split()) if name == "description" else _only_number(text)
            if value is not None:
                values[name] = value
                refs.append(cell["ref"])
        return {"lineNo": line["lineNo"], "fields": values, "sourceRefs": refs}
