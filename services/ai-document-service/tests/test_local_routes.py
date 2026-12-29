"""POST /internal/local/extractions with real PDFs, real child processes and no mocks."""

import io
import os
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.api.local import _RunnerHolder
from app.core.config import get_settings
from app.core.limits import LocalLimits
from app.main import app
from app.services.local_runner import LocalRunner
from tests import local_targets
from tests.conftest import TEST_SECRET, make_settings
from tests.pdf_builder import png_bytes, render_image
from tests.test_local_fields import TAX_INVOICE

pytest.importorskip("pdfplumber", reason="local extras not installed (requirements-local.txt)")

DEMO_DIR = Path(__file__).resolve().parents[3] / "demo" / "invoices"
FIXTURES = Path(__file__).parent / "fixtures"
ROUTE = "/internal/local/extractions"
HEADERS = {"X-Internal-Secret": TEST_SECRET}
PDF = "application/pdf"


@pytest.fixture
def local(request: pytest.FixtureRequest) -> Iterator[TestClient]:
    overrides: dict[str, Any] = getattr(request, "param", {})
    _RunnerHolder.runner = None
    app.dependency_overrides[get_settings] = lambda: make_settings(aws_live="no", **overrides)
    yield TestClient(app)
    app.dependency_overrides.clear()
    _RunnerHolder.runner = None


def post(client: TestClient, data: bytes, mime: str = PDF, token: str = "job-1", **kw: Any) -> Any:
    return client.post(
        ROUTE,
        params={"jobToken": token, "mimeType": mime},
        content=data,
        headers={**HEADERS, "Content-Type": "application/octet-stream"},
        **kw,
    )


def demo(name: str) -> bytes:
    return (DEMO_DIR / f"{name}.pdf").read_bytes()


def png(width: int, height: int) -> bytes:
    buffer = io.BytesIO()
    Image.new("L", (width, height), 255).save(buffer, "PNG")
    return buffer.getvalue()


def pdf_without_text() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (200, 200), (250, 250, 250)).save(buffer, "PDF")
    return buffer.getvalue()


# asyncio on Windows connects a loopback socket pair to itself; that is not network use.
def _loopback(address: Any) -> bool:
    return isinstance(address, tuple) and address[0] in ("127.0.0.1", "::1")


def error(response: Any) -> dict[str, Any]:
    body: dict[str, Any] = response.json()["error"]
    return body


def test_it_needs_the_internal_secret(local: TestClient) -> None:
    response = local.post(ROUTE, params={"jobToken": "j", "mimeType": PDF}, content=b"x")
    assert response.status_code == 401


def test_it_is_not_available_outside_local_mode(client: TestClient) -> None:
    response = post(client, demo("SUM-2026-00432"))  # the default test mode is demo
    assert response.status_code == 409
    assert error(response)["code"] == "LOCAL_NOT_ENABLED"


def test_a_digital_pdf_is_read_from_its_text_layer(local: TestClient) -> None:
    response = post(local, demo("SUM-2026-00432"))

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["providerMode"] == "LOCAL"
    assert body["engine"]["name"] == "pdfplumber"
    assert body["engine"]["ocr"] is None
    assert body["complete"] is True
    mapped = body["mapped"]
    assert mapped["providerMode"] == "LOCAL"
    assert mapped["pageCount"] == body["pageCount"] == 1
    keyed = {f["fieldKey"]: f["rawText"] for f in mapped["fields"]}
    assert keyed["invoice.number"] == "SUM-2026-00432"  # the printed text, unchanged
    assert keyed["amount.total"] == "1125.80"
    for field in mapped["fields"]:
        assert field["fieldKey"] is not None  # only recognised fields are returned
        assert field["confidence"] is None  # PDF text has no recognition confidence
        assert field["origin"] == "TEXT_LAYER"
        box = field["bbox"]
        assert all(0 <= box[k] <= 1 for k in ("left", "top", "width", "height"))
        assert box["left"] + box["width"] <= 1.0001 and box["top"] + box["height"] <= 1.0001
    assert mapped["rawPages"][0]["engine"] == "pdfplumber"


def test_every_page_of_a_multi_page_pdf_is_read(local: TestClient) -> None:
    body = post(local, demo("HCS-10190-two-pages")).json()

    assert body["pageCount"] == 2
    assert {f["page"] for f in body["mapped"]["fields"]} == {1, 2}
    assert len(body["mapped"]["rawPages"]) == 2


@pytest.mark.parametrize("local", [{"local_max_pages": 1}], indirect=True)
def test_a_document_over_the_page_limit_fails_clearly(local: TestClient) -> None:
    response = post(local, demo("HCS-10190-two-pages"))

    assert response.status_code == 422
    assert error(response)["code"] == "LOCAL_TOO_MANY_PAGES"
    assert "2 pages" in error(response)["message"] and "at most 1" in error(response)["message"]
    assert error(response)["details"] == {"retryable": False}


@pytest.mark.parametrize(
    ("data", "needle"),
    [
        (b"%PDF-1.4\n", "damaged"),
        (bytes(range(256)) * 8, "damaged"),
        ((FIXTURES / "encrypted.pdf").read_bytes(), "password"),
    ],
    ids=["header-only", "random-bytes", "encrypted"],
)
def test_unreadable_pdfs_are_refused_without_retry(
    local: TestClient, data: bytes, needle: str
) -> None:
    response = post(local, data)

    assert response.status_code == 422
    assert error(response)["code"] == "LOCAL_UNREADABLE_DOCUMENT"
    assert needle in error(response)["message"]
    assert error(response)["details"] == {"retryable": False}


def test_a_pdf_page_with_nothing_readable_says_so_and_is_not_a_success(local: TestClient) -> None:
    response = post(local, pdf_without_text())  # a picture with no text: OCR finds nothing

    assert response.status_code == 422
    assert error(response)["code"] == "LOCAL_NO_TEXT"
    assert error(response)["details"] == {"retryable": False}


def test_a_blank_image_says_nothing_was_readable(local: TestClient) -> None:
    response = post(local, png(100, 100), "image/png")

    assert response.status_code == 422
    assert error(response)["code"] == "LOCAL_NO_TEXT"
    assert "clearer copy" in error(response)["message"]


def test_a_scanned_invoice_image_is_read_by_ocr_in_the_extraction_process(
    local: TestClient,
) -> None:
    response = post(local, png_bytes(render_image(TAX_INVOICE)), "image/png")

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["engine"]["ocr"].startswith("rapidocr-onnxruntime")
    keyed = {f["fieldKey"]: f for f in body["mapped"]["fields"]}
    assert keyed["invoice.number"]["rawText"] == "BH/2026/0098"
    assert keyed["invoice.number"]["origin"] == "OCR"
    assert 0 < keyed["invoice.number"]["confidence"] <= 100


@pytest.mark.parametrize("local", [{"local_max_image_pixels": 10_000}], indirect=True)
def test_an_oversized_image_is_refused_from_its_header(local: TestClient) -> None:
    response = post(local, png(2000, 1000), "image/png")  # 2 megapixels, tiny on the wire

    assert response.status_code == 422
    assert error(response)["code"] == "LOCAL_UNREADABLE_DOCUMENT"
    assert "megapixel" in error(response)["message"]


@pytest.mark.parametrize("local", [{"local_max_document_bytes": 1000}], indirect=True)
def test_a_document_over_the_size_limit_is_refused_while_reading(local: TestClient) -> None:
    response = post(local, b"%PDF-1.4" + b" " * 5000)

    assert response.status_code == 413
    assert error(response)["code"] == "PAYLOAD_TOO_LARGE"


def test_input_is_validated(local: TestClient) -> None:
    assert post(local, b"x", "text/plain").status_code == 415
    assert post(local, b"").status_code == 400
    assert post(local, b"x", token="bad token!").status_code == 400


def test_nothing_is_written_to_disk_or_sent_over_the_network(local: TestClient) -> None:
    """A real extraction in the child, and a body of several megabytes in this process.

    The framework spools multipart uploads above ~1 MB to a temporary file; this route must not.
    """
    _RunnerHolder.runner = LocalRunner(
        LocalLimits.from_settings(make_settings(aws_live="no")), local_targets.audited_worker
    )
    parent_events: list[str] = []

    def hook(event: str, args: tuple[Any, ...]) -> None:
        if not armed:
            return
        if event == "open" and isinstance(args[0], str | bytes):
            mode, flags = args[1], args[2]
            if (isinstance(mode, str) and any(c in mode for c in "wax+")) or (
                isinstance(flags, int)
                and flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND)
            ):
                parent_events.append(f"write-open {args[0]!r}")
        elif event.startswith("tempfile.") or event == "socket.getaddrinfo":
            parent_events.append(event)
        elif event == "socket.connect" and not _loopback(args[1]):
            parent_events.append(f"{event} {args[1]!r}")

    armed = False
    sys.addaudithook(hook)

    armed = True
    extracted = post(local, demo("SUM-2026-00432"))
    big = io.BytesIO()
    noisy = Image.effect_noise((1600, 1600), 90).convert("RGB")
    noisy.save(big, "PDF")  # several megabytes, no text layer
    oversized_body = post(local, big.getvalue(), token="job-big")
    scanned = post(local, png_bytes(render_image(TAX_INVOICE)), "image/png", token="job-ocr")
    armed = False

    assert extracted.status_code == 200, extracted.text  # includes the child's own audit
    assert scanned.status_code == 200, scanned.text  # OCR in the audited child: models in memory
    assert len(big.getvalue()) > 1_000_000
    assert oversized_body.status_code in (200, 422)  # read (as noise) or refused; never spooled
    assert parent_events == []


def test_a_build_without_the_local_libraries_says_so(monkeypatch: pytest.MonkeyPatch) -> None:
    """An AWS-only image starts fine; a local request gets a clear, non-retryable answer."""
    import sys

    from app.extractors.local_errors import LocalFailure
    from app.extractors.local_worker import extract

    monkeypatch.setitem(sys.modules, "pdfplumber", None)  # makes `import pdfplumber` fail
    monkeypatch.delitem(sys.modules, "app.extractors.pdf_text", raising=False)

    with pytest.raises(LocalFailure) as raised:
        extract(b"%PDF-1.4", "application/pdf", LocalLimits.from_settings(make_settings()))

    assert raised.value.code == "LOCAL_NOT_INSTALLED"
    assert raised.value.retryable is False
    assert "requirements-local.txt" in raised.value.message
