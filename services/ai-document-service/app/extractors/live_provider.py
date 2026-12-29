"""Live provider: stage the document in S3, then run asynchronous Textract on it."""

import logging

from app.core.errors import AppError
from app.extractors.provider import Document
from app.extractors.textract_client import OPERATION, TextractClient
from app.extractors.textract_mapper import map_expense_pages, warning_messages
from app.schemas.expense import ProviderMode
from app.schemas.textract import JobResultResponse, JobStatus, StartJobResponse
from app.services.staging import S3Staging

logger = logging.getLogger(__name__)

_MAPPABLE = frozenset({JobStatus.SUCCEEDED, JobStatus.PARTIAL_SUCCESS})


class LiveExpenseProvider:
    def __init__(self, textract: TextractClient, staging: S3Staging) -> None:
        self._textract = textract
        self._staging = staging

    def start(self, document: Document) -> StartJobResponse:
        key = self._staging.put(document.job_token, document.data, document.mime_type)
        try:
            job_id = self._textract.start(
                self._staging.bucket, key, document.job_token, document.job_tag
            )
        except AppError as error:
            if not (error.details or {}).get("retryable"):
                self._discard(key)
            raise
        return StartJobResponse(
            providerJobId=job_id,
            operation=OPERATION,
            status=JobStatus.IN_PROGRESS,
            providerMode=ProviderMode.LIVE,
            stagingKey=key,
        )

    def get(self, job_id: str) -> JobResultResponse:
        job = self._textract.get(job_id)
        mapped = (
            map_expense_pages(job.pages, ProviderMode.LIVE) if job.status in _MAPPABLE else None
        )
        return JobResultResponse(
            status=job.status,
            providerMode=ProviderMode.LIVE,
            pagesRetrieved=len(job.pages),
            complete=job.complete,
            statusMessage=job.status_message,
            warnings=warning_messages(job.pages),
            mapped=mapped,
        )

    def delete_staging(self, key: str) -> bool:
        self._staging.delete(key)
        return True

    def _discard(self, key: str) -> None:
        """Best effort: the bucket lifecycle rule is the backstop (docs/11)."""
        try:
            self._staging.delete(key)
        except AppError:
            logger.warning("Could not delete the staged object after a rejected start")
