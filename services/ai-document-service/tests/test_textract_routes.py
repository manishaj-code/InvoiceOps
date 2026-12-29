"""Routes with the demo adapter and the bundled demo invoices."""

from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.schemas.field_keys import FieldKey
from tests.conftest import TEST_SECRET, make_settings

DEMO_DIR = Path(__file__).resolve().parents[3] / "demo" / "invoices"
ROUTE = "/internal/textract/expense-jobs"
HEADERS = {"X-Internal-Secret": TEST_SECRET}


def start(client: TestClient, data: bytes, mime: str = "application/pdf", **form: str) -> Any:
    return client.post(
        ROUTE,
        headers=HEADERS,
        files={"file": ("invoice.pdf", data, mime)},
        data={"jobToken": "token-1", "mimeType": mime, **form},
    )


def run(client: TestClient, name: str) -> dict[str, Any]:
    started = start(client, (DEMO_DIR / f"{name}.pdf").read_bytes())
    assert started.status_code == 200, started.text
    job = client.get(f"{ROUTE}/{started.json()['providerJobId']}", headers=HEADERS)
    assert job.status_code == 200, job.text
    body: dict[str, Any] = job.json()
    return body


def values(body: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {f["fieldKey"]: f for f in body["mapped"]["fields"] if f["fieldKey"]}


@pytest.mark.parametrize("name", sorted(p.stem for p in DEMO_DIR.glob("*.pdf")))
def test_every_demo_invoice_has_a_labelled_fixture(client: TestClient, name: str) -> None:
    body = run(client, name)

    assert body["providerMode"] == body["mapped"]["providerMode"] == "DEMO"
    assert body["status"] == "SUCCEEDED" and body["complete"] is True
    found = values(body)
    for key in ("invoice.number", "invoice.date", "vendor.name", "invoice.currency"):
        assert key in found
    assert FieldKey.AMOUNT_TOTAL in found
    assert body["mapped"]["lineItems"]
    for field in found.values():
        box = field["bbox"]
        assert 0 <= box["left"] < box["left"] + box["width"] <= 1
        assert 0 <= box["top"] < box["top"] + box["height"] <= 1


def test_gst_invoice_maps_tax_components_and_gstin(client: TestClient) -> None:
    found = values(run(client, "STS-26-27-152-gst"))

    assert found["vendor.gstin"]["rawText"] == "29AAAAA0000A1ZY"
    assert found["tax.cgst"]["rawText"] == found["tax.sgst"]["rawText"] == "4536.00"
    assert found["tax.cgst.rate"]["rawText"] == "9%"
    assert found["amount.total"]["currency"] == "INR"


def test_missing_fields_stay_missing(client: TestClient) -> None:
    found = values(run(client, "NFC-2261-missing-fields"))

    assert "invoice.dueDate" not in found and "invoice.paymentTerms" not in found
    assert "amount.taxTotal" not in found


def test_low_confidence_values_are_reported_as_is(client: TestClient) -> None:
    found = values(run(client, "IPW-0617-faded-scan"))

    assert found["amount.total"]["confidence"] == 54.2
    assert found["invoice.number"]["confidence"] == 61.4


def test_two_page_invoice(client: TestClient) -> None:
    body = run(client, "HCS-10190-two-pages")

    assert body["pagesRetrieved"] == body["mapped"]["pageCount"] == 2
    assert values(body)["amount.total"]["page"] == 2
    assert [line["cells"][0]["page"] for line in body["mapped"]["lineItems"]] == [1, 1, 2, 2]


def test_wrong_total_is_not_corrected(client: TestClient) -> None:
    found = values(run(client, "CL-7902-wrong-total"))

    assert found["amount.subtotal"]["rawText"] == "500.00"
    assert found["amount.total"]["rawText"] == "591.25"


def test_rescan_is_a_different_file_with_the_same_invoice(client: TestClient) -> None:
    original = values(run(client, "SUM-2026-00432"))
    rescan = values(run(client, "SUM-2026-00432-rescan"))

    for key in ("invoice.number", "vendor.name", "amount.total"):
        assert original[key]["rawText"] == rescan[key]["rawText"]


def test_unknown_document_is_refused_not_invented(client: TestClient) -> None:
    response = start(client, b"%PDF-1.4 something else")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "DEMO_NO_FIXTURE"


def test_demo_delete_staging_reports_nothing_deleted(client: TestClient) -> None:
    key = f"staging/token-1/{'a' * 64}.pdf"

    response = client.delete(f"{ROUTE}/demo-x/staging", headers=HEADERS, params={"key": key})

    assert response.json() == {"deleted": False}


@pytest.mark.parametrize("key", ["", "other/object", "staging/../secrets.pdf"])
def test_delete_is_limited_to_staging_keys(client: TestClient, key: str) -> None:
    response = client.delete(f"{ROUTE}/job/staging", headers=HEADERS, params={"key": key})

    assert response.status_code == 400


@pytest.mark.parametrize(
    ("data", "mime", "form", "status", "code"),
    [
        (b"x", "text/csv", {}, 415, "UNSUPPORTED_MEDIA_TYPE"),
        (b"", "application/pdf", {}, 400, "VALIDATION_FAILED"),
        (b"x", "application/pdf", {"jobToken": "bad token"}, 400, "VALIDATION_FAILED"),
        (b"x", "application/pdf", {"jobTag": "bad/tag"}, 400, "VALIDATION_FAILED"),
    ],
)
def test_start_validates_its_input(
    client: TestClient, data: bytes, mime: str, form: dict[str, str], status: int, code: str
) -> None:
    response = start(client, data, mime, **form)

    assert response.status_code == status
    assert response.json()["error"]["code"] == code


def test_live_mode_without_aws_configuration_is_503_and_never_demo(client: TestClient) -> None:
    app.dependency_overrides[get_settings] = lambda: make_settings(ai_mode="live")

    response = start(client, (DEMO_DIR / "SUM-2026-00432.pdf").read_bytes())

    assert response.status_code == 503
    error = response.json()["error"]
    assert error["code"] == "AWS_NOT_CONFIGURED"
    assert error["details"] == {"retryable": False}
