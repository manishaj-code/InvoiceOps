"""Demo provider: synthetic Textract-shaped fixtures for the known demo documents only.

Files are recognised by sha256. Unknown files are refused, never answered with invented data.
Fixtures are written by `npm run gen:demo-assets`, together with the PDFs they describe.
"""

import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.core.errors import AppError
from app.extractors.provider import Document
from app.extractors.textract_mapper import map_expense_pages, warning_messages
from app.schemas.expense import ProviderMode
from app.schemas.textract import JobResultResponse, JobStatus, StartJobResponse

FIXTURE_DIR = Path(__file__).parent / "demo_fixtures"
OPERATION = "DEMO_FIXTURE"
_JOB_PREFIX = "demo-"


@lru_cache
def load_fixtures() -> dict[str, list[dict[str, Any]]]:
    """sha256 of a demo document -> its result pages."""
    fixtures = (json.loads(p.read_text(encoding="utf-8")) for p in FIXTURE_DIR.glob("*.json"))
    return {f["sha256"]: f["responses"] for f in fixtures}


class DemoExpenseProvider:
    def start(self, document: Document) -> StartJobResponse:
        digest = hashlib.sha256(document.data).hexdigest()
        _pages(digest)  # refuse unknown documents before a job exists
        return StartJobResponse(
            providerJobId=f"{_JOB_PREFIX}{digest}",
            operation=OPERATION,
            status=JobStatus.IN_PROGRESS,
            providerMode=ProviderMode.DEMO,
        )

    def get(self, job_id: str) -> JobResultResponse:
        pages = _pages(job_id.removeprefix(_JOB_PREFIX))
        return JobResultResponse(
            status=JobStatus.SUCCEEDED,
            providerMode=ProviderMode.DEMO,
            pagesRetrieved=len(pages),
            complete=True,
            warnings=warning_messages(pages),
            mapped=map_expense_pages(pages, ProviderMode.DEMO),
        )

    def delete_staging(self, key: str) -> bool:
        return False  # demo mode never stages anything


def _pages(digest: str) -> list[dict[str, Any]]:
    pages = load_fixtures().get(digest)
    if pages is None:
        raise AppError(
            "DEMO_NO_FIXTURE",
            422,
            "Demo mode can only process the bundled demo invoices",
            {"retryable": False},
        )
    return pages
