"""Ask the model, validate its JSON (one repair try), then verify every value (docs/12)."""

import logging
import re
import time

from pydantic import ValidationError

from app.core.errors import AppError
from app.normalizers.model_client import ModelClient, ModelReply, Turn
from app.normalizers.prompt import PROMPT_VERSION, SYSTEM_PROMPT, build_input
from app.schemas.normalization import (
    ModelOutput,
    NormalizationMeta,
    NormalizationResult,
    NormalizeRequest,
)
from app.validators.grounding import ground

logger = logging.getLogger(__name__)

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$")
_MAX_REPORTED_ERRORS = 10


def normalize(request: NormalizeRequest, client: ModelClient) -> NormalizationResult:
    started = time.monotonic()
    turns = [Turn("user", build_input(request))]
    replies = [client.complete(SYSTEM_PROMPT, turns)]
    output, problem = _parse(replies[0])

    if output is None:
        logger.warning("Model reply was not valid; asking once for a repair")
        turns += [
            Turn("assistant", replies[0].text or "(empty)"),
            Turn("user", f"That reply was invalid ({problem}). Return only the corrected JSON."),
        ]
        replies.append(client.complete(SYSTEM_PROMPT, turns))
        output, problem = _parse(replies[-1])
    if output is None:
        raise AppError(
            "NORMALIZATION_FAILED",
            422,
            "The model did not return a valid normalization",
            {"retryable": False},
        )

    checked = ground(output, request)
    return NormalizationResult(
        **checked.model_dump(),
        meta=NormalizationMeta(
            modelId=client.model_id,
            region=client.region,
            promptVersion=PROMPT_VERSION,
            latencyMs=round((time.monotonic() - started) * 1000),
            inputTokens=_total([r.input_tokens for r in replies]),
            outputTokens=_total([r.output_tokens for r in replies]),
            structuredOutputs=replies[-1].structured,
        ),
    )


def _parse(reply: ModelReply) -> tuple[ModelOutput | None, str]:
    """The validated output, or why it was refused (locations only, no document text)."""
    if reply.truncated:
        return None, "the reply was cut off"
    try:
        return ModelOutput.model_validate_json(_FENCE.sub("", reply.text.strip())), ""
    except ValidationError as error:
        problems = [
            f"{'.'.join(map(str, e['loc'])) or 'root'}: {e['type']}"
            for e in error.errors()[:_MAX_REPORTED_ERRORS]
        ]
        return None, "; ".join(problems)


def _total(counts: list[int | None]) -> int | None:
    known = [c for c in counts if c is not None]
    return sum(known) if known else None
