"""Live Textract + Bedrock smoke test. Makes real, billable AWS calls with a fictional demo invoice.

Run from the repo root: node scripts/ai.mjs -m scripts.live_smoke
Uses the AWS settings from `.env` regardless of AI_MODE, and removes the staged object.
"""

import sys
import time
import uuid
from pathlib import Path

from app.core.config import AiMode, Settings, get_settings
from app.core.errors import AppError
from app.extractors.provider import Document
from app.normalizers.bedrock_normalizer import normalize
from app.schemas.expense import ExpenseResult
from app.schemas.normalization import NormalizeRequest, OrgContext
from app.schemas.textract import JobStatus
from app.services.expense_provider import get_expense_provider
from app.services.normalizer_provider import get_normalizer

SAMPLE = Path(__file__).resolve().parents[3] / "demo" / "invoices" / "STS-26-27-152-gst.pdf"
MAX_WAIT_SECONDS = 180
POLL_SECONDS = 5


def main() -> int:
    settings = get_settings().model_copy(update={"ai_mode": AiMode.LIVE})
    try:
        provider = get_expense_provider(settings)
        document = Document(SAMPLE.read_bytes(), "application/pdf", str(uuid.uuid4()), "smoke")
        started = provider.start(document)
        print(f"started job in {settings.aws_region}, staged object written")
        try:
            deadline = time.monotonic() + MAX_WAIT_SECONDS
            job = provider.get(started.providerJobId)
            while job.status is JobStatus.IN_PROGRESS and time.monotonic() < deadline:
                time.sleep(POLL_SECONDS)
                job = provider.get(started.providerJobId)
        finally:
            if started.stagingKey:
                provider.delete_staging(started.stagingKey)
                print("staged object deleted")
    except AppError as error:
        print(f"FAILED {error.code}: {error.message}")
        return 1

    print(f"status={job.status} resultPages={job.pagesRetrieved} warnings={job.warnings}")
    if job.mapped is None:
        return 1
    print(f"documentPages={job.mapped.pageCount} lineItems={len(job.mapped.lineItems)}")
    normalization_ok = _smoke_normalization(job.mapped, settings)
    for field in job.mapped.fields:
        confidence = "n/a" if field.confidence is None else f"{field.confidence:.1f}"
        print(f"  {field.type:<24} {field.fieldKey or '-':<22} {confidence:>5}  {field.rawText!r}")
    return 0 if normalization_ok else 1


def _smoke_normalization(mapped: ExpenseResult, settings: Settings) -> bool:
    request = NormalizeRequest(
        result=mapped.model_copy(update={"rawPages": []}),
        context=OrgContext(defaultCurrency="INR", locale="en-IN", dateFormatHint="DMY"),
    )
    try:
        result = normalize(request, get_normalizer(settings).client)
    except AppError as error:
        print(f"NORMALIZATION FAILED {error.code}: {error.message}")
        return False
    meta = result.meta
    print(
        f"normalized model={meta.modelId} structuredOutputs={meta.structuredOutputs} "
        f"fields={len(result.fields)} lines={len(result.lineItems)} "
        f"warnings={result.warnings} latencyMs={meta.latencyMs}"
    )
    return True


if __name__ == "__main__":
    sys.exit(main())
