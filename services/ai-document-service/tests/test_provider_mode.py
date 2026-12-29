"""`ProviderMode.LOCAL` is part of the contract the backend validates (docs/31)."""

import pytest
from pydantic import ValidationError

from app.schemas.expense import ExpenseResult, ProviderMode


def _result(mode: str) -> dict[str, object]:
    return {
        "providerMode": mode,
        "pageCount": 1,
        "fields": [],
        "lineItems": [],
        "warnings": [],
        "rawPages": [],
    }


def test_provider_modes_match_the_database_enum() -> None:
    assert [m.value for m in ProviderMode] == ["LIVE", "DEMO", "LOCAL"]


def test_local_result_round_trips_with_its_mode() -> None:
    result = ExpenseResult.model_validate(_result("LOCAL"))

    assert result.providerMode is ProviderMode.LOCAL
    assert result.model_dump(mode="json")["providerMode"] == "LOCAL"


@pytest.mark.parametrize("mode", ["local", "LAN", ""])
def test_unknown_provider_modes_are_rejected(mode: str) -> None:
    with pytest.raises(ValidationError):
        ExpenseResult.model_validate(_result(mode))
