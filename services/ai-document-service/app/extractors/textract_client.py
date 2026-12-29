"""Thin wrapper over asynchronous Textract expense analysis: start, and read all result pages."""

from dataclasses import dataclass
from typing import Any

from botocore.exceptions import BotoCoreError, ClientError

from app.core.aws_errors import provider_error
from app.schemas.textract import JobStatus

OPERATION = "StartExpenseAnalysis"
MAX_RESULTS = 20  # API maximum
MAX_RESULT_PAGES = 500  # safety bound; 3000 pages at 20 documents per response is 150


@dataclass(frozen=True)
class TextractJob:
    status: JobStatus
    status_message: str | None
    pages: list[dict[str, Any]]
    complete: bool


class TextractClient:
    def __init__(self, client: Any) -> None:
        self._client = client

    def start(self, bucket: str, key: str, job_token: str, job_tag: str | None) -> str:
        request: dict[str, Any] = {
            "DocumentLocation": {"S3Object": {"Bucket": bucket, "Name": key}},
            "ClientRequestToken": job_token,
        }
        if job_tag:
            request["JobTag"] = job_tag
        try:
            return str(self._client.start_expense_analysis(**request)["JobId"])
        except (BotoCoreError, ClientError) as exc:
            raise provider_error(exc, "Textract") from exc

    def get(self, job_id: str) -> TextractJob:
        pages: list[dict[str, Any]] = []
        token: str | None = None
        while True:
            request: dict[str, Any] = {"JobId": job_id, "MaxResults": MAX_RESULTS}
            if token:
                request["NextToken"] = token
            try:
                response = self._client.get_expense_analysis(**request)
            except (BotoCoreError, ClientError) as exc:
                raise provider_error(exc, "Textract") from exc

            status = JobStatus(response["JobStatus"])
            message = response.get("StatusMessage")
            if status is JobStatus.IN_PROGRESS:
                return TextractJob(status, message, [], complete=False)

            pages.append({k: v for k, v in response.items() if k != "ResponseMetadata"})
            token = response.get("NextToken")
            if not token or len(pages) >= MAX_RESULT_PAGES:
                return TextractJob(status, message, pages, complete=not token)
