"""Internal local-extraction route (docs/09, docs/31). Only active when AWS_LIVE=no."""

from fastapi import APIRouter, Depends, Query, Request

from app.core.config import AiMode, Settings, get_settings
from app.core.documents import EXTENSIONS
from app.core.errors import AppError
from app.core.limits import LocalLimits
from app.core.security import require_internal_secret
from app.schemas.local import LocalExtractionResponse
from app.schemas.textract import JOB_TOKEN_PATTERN
from app.services.local_runner import LocalRunner

router = APIRouter(
    prefix="/internal/local/extractions",
    tags=["local"],
    dependencies=[Depends(require_internal_secret)],
)


class _RunnerHolder:
    runner: LocalRunner | None = None


def get_local_runner(settings: Settings = Depends(get_settings)) -> LocalRunner:
    """One runner per process so the busy and in-progress checks see every request."""
    if settings.mode is not AiMode.LOCAL:
        raise AppError(
            "LOCAL_NOT_ENABLED",
            409,
            "Local extraction is only available when AWS_LIVE=no",
            {"retryable": False},
        )
    limits = LocalLimits.from_settings(settings)
    holder = _RunnerHolder
    if holder.runner is None or holder.runner.limits != limits:
        holder.runner = LocalRunner(limits)
    return holder.runner


@router.post("", response_model=LocalExtractionResponse)
async def extract_document(
    request: Request,
    jobToken: str = Query(pattern=JOB_TOKEN_PATTERN),
    mimeType: str = Query(),
    runner: LocalRunner = Depends(get_local_runner),
) -> LocalExtractionResponse:
    """The document is the raw request body: multipart uploads above ~1 MB are spooled to a
    temporary file by the framework, which the in-memory rule forbids."""
    if mimeType not in EXTENSIONS:
        raise AppError("UNSUPPORTED_MEDIA_TYPE", 415, "Only PDF, JPEG and PNG are supported")
    limit = runner.limits.max_document_bytes
    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > limit:
            raise AppError("PAYLOAD_TOO_LARGE", 413, "The document is larger than the upload limit")
        chunks.append(chunk)
    data = b"".join(chunks)
    if not data:
        raise AppError("VALIDATION_FAILED", 400, "The document is empty")
    return await runner.run(data, mimeType, jobToken, request.is_disconnected)
