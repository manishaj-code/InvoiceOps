"""Ask the model which intent a question is, then check the answer against the caller's list.

A reply that is not valid JSON, names an intent that was not offered, or uses a parameter the
intent does not declare is refused after one repair try. The model never decides what is allowed.
"""

import logging
import re
import time
from typing import Protocol

from pydantic import ValidationError

from app.core.errors import AppError
from app.normalizers.interpret_prompt import (
    OUTPUT_SCHEMA,
    PROMPT_VERSION,
    SYSTEM_PROMPT,
    build_input,
)
from app.normalizers.model_client import ModelReply, OutputSchema, Turn
from app.schemas.interpret import (
    MAX_PARAM_CHARS,
    InterpretMeta,
    InterpretOutput,
    InterpretRequest,
    InterpretResult,
)

logger = logging.getLogger(__name__)

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$")


class SchemaModel(Protocol):
    model_id: str
    region: str

    def complete(
        self, system: str, turns: list[Turn], schema: OutputSchema | None = None
    ) -> ModelReply: ...


def interpret(request: InterpretRequest, client: SchemaModel) -> InterpretResult:
    started = time.monotonic()
    turns = [Turn("user", build_input(request))]
    reply = client.complete(SYSTEM_PROMPT, turns, OUTPUT_SCHEMA)
    output, problem = _check(reply, request)

    if output is None:
        logger.warning("Interpretation was not valid; asking once for a repair")
        turns += [
            Turn("assistant", reply.text or "(empty)"),
            Turn("user", f"That reply was invalid ({problem}). Return only the corrected JSON."),
        ]
        output, problem = _check(client.complete(SYSTEM_PROMPT, turns, OUTPUT_SCHEMA), request)
    if output is None:
        raise AppError(
            "INTERPRETATION_FAILED",
            422,
            "The model did not return a usable interpretation",
            {"retryable": False},
        )

    return InterpretResult(
        intent=output.intent,
        params=output.params if output.intent else {},
        clarification=None if output.intent else output.clarification,
        meta=InterpretMeta(
            modelId=client.model_id,
            region=client.region,
            promptVersion=PROMPT_VERSION,
            latencyMs=round((time.monotonic() - started) * 1000),
        ),
    )


def _check(reply: ModelReply, request: InterpretRequest) -> tuple[InterpretOutput | None, str]:
    """The validated output, or why it was refused (never the model's text)."""
    if reply.truncated:
        return None, "the reply was cut off"
    try:
        output = InterpretOutput.model_validate_json(_FENCE.sub("", reply.text.strip()))
    except ValidationError as error:
        return None, "; ".join(f"{'.'.join(map(str, e['loc'])) or 'root'}" for e in error.errors())
    if output.intent is None:
        return output, ""

    offered = {intent.name: intent for intent in request.intents}
    spec = offered.get(output.intent)
    if spec is None:
        return None, "the intent is not one of the offered intents"
    unknown = sorted(set(output.params) - set(spec.params))
    if unknown:
        return None, f"parameters not declared for this intent: {', '.join(unknown)}"
    if any(len(value) > MAX_PARAM_CHARS for value in output.params.values()):
        return None, "a parameter value is too long"
    return output, ""
