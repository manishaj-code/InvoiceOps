"""Request and response contracts of the internal expense-job routes (docs/09)."""

from enum import StrEnum

from pydantic import BaseModel

from app.schemas.expense import ExpenseResult, ProviderMode

JOB_TOKEN_PATTERN = r"^[A-Za-z0-9_-]{1,64}$"  # Textract ClientRequestToken
JOB_TAG_PATTERN = r"^[A-Za-z0-9_.:-]{1,64}$"  # Textract JobTag
STAGING_KEY_PATTERN = r"^staging/[A-Za-z0-9_-]{1,64}/[0-9a-f]{64}\.(pdf|jpg|png)$"


class JobStatus(StrEnum):
    IN_PROGRESS = "IN_PROGRESS"
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"
    PARTIAL_SUCCESS = "PARTIAL_SUCCESS"


class StartJobResponse(BaseModel):
    providerJobId: str
    operation: str
    status: JobStatus
    providerMode: ProviderMode
    stagingKey: str | None = None  # null when nothing was staged (demo)


class JobResultResponse(BaseModel):
    status: JobStatus
    providerMode: ProviderMode
    pagesRetrieved: int
    complete: bool
    statusMessage: str | None = None
    warnings: list[str]
    mapped: ExpenseResult | None = None  # only for SUCCEEDED and PARTIAL_SUCCESS


class DeleteStagingResponse(BaseModel):
    deleted: bool
