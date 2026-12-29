"""Internal expense-job routes (docs/09)."""

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile

from app.core.documents import EXTENSIONS
from app.core.errors import AppError
from app.core.security import require_internal_secret
from app.extractors.provider import Document, ExpenseProvider
from app.schemas.textract import (
    JOB_TAG_PATTERN,
    JOB_TOKEN_PATTERN,
    STAGING_KEY_PATTERN,
    DeleteStagingResponse,
    JobResultResponse,
    StartJobResponse,
)
from app.services.expense_provider import get_expense_provider

router = APIRouter(
    prefix="/internal/textract/expense-jobs",
    tags=["textract"],
    dependencies=[Depends(require_internal_secret)],
)


@router.post("", response_model=StartJobResponse)
def start_expense_job(
    file: UploadFile = File(),
    jobToken: str = Form(pattern=JOB_TOKEN_PATTERN),
    mimeType: str = Form(),
    jobTag: str | None = Form(default=None, pattern=JOB_TAG_PATTERN),
    provider: ExpenseProvider = Depends(get_expense_provider),
) -> StartJobResponse:
    if mimeType not in EXTENSIONS:
        raise AppError("UNSUPPORTED_MEDIA_TYPE", 415, "Only PDF, JPEG and PNG are supported")
    data = file.file.read()
    if not data:
        raise AppError("VALIDATION_FAILED", 400, "The document is empty")
    return provider.start(Document(data, mimeType, jobToken, jobTag))


@router.get("/{job_id}", response_model=JobResultResponse)
def get_expense_job(
    job_id: str, provider: ExpenseProvider = Depends(get_expense_provider)
) -> JobResultResponse:
    return provider.get(job_id)


@router.delete("/{job_id}/staging", response_model=DeleteStagingResponse)
def delete_staging_object(
    job_id: str,
    key: str = Query(pattern=STAGING_KEY_PATTERN),
    provider: ExpenseProvider = Depends(get_expense_provider),
) -> DeleteStagingResponse:
    """`key` is the `stagingKey` returned by the start call; the service keeps no job state."""
    return DeleteStagingResponse(deleted=provider.delete_staging(key))
