"""What the expense-job routes need from an extraction provider (live Textract or demo)."""

from dataclasses import dataclass
from typing import Protocol

from app.schemas.textract import JobResultResponse, StartJobResponse


@dataclass(frozen=True)
class Document:
    data: bytes
    mime_type: str
    job_token: str
    job_tag: str | None = None


class ExpenseProvider(Protocol):
    def start(self, document: Document) -> StartJobResponse: ...

    def get(self, job_id: str) -> JobResultResponse: ...

    def delete_staging(self, key: str) -> bool: ...
