"""Text-in, text-out model access: Bedrock Converse.

Structured output support depends on the model, so it is probed on the first call and
remembered. Without it the reply is plain JSON that the caller validates.
"""

import json
import logging
from dataclasses import dataclass
from typing import Any, Protocol

from botocore.exceptions import BotoCoreError, ClientError

from app.core.aws_errors import provider_error
from app.schemas.normalization import ModelOutput

logger = logging.getLogger(__name__)

MAX_OUTPUT_TOKENS = 8000
_UNSUPPORTED_HINTS = ("outputconfig", "output_config", "textformat", "structured", "schema")

# (model, region) -> whether Converse accepted a JSON schema.
_structured_support: dict[tuple[str, str], bool] = {}


@dataclass(frozen=True)
class Turn:
    role: str  # "user" or "assistant"
    text: str


@dataclass(frozen=True)
class OutputSchema:
    """A JSON schema the reply must follow, when the model supports structured output."""

    name: str
    json_schema: dict[str, Any]


@dataclass(frozen=True)
class ModelReply:
    text: str
    truncated: bool = False
    input_tokens: int | None = None
    output_tokens: int | None = None
    structured: bool | None = None


class ModelClient(Protocol):
    model_id: str
    region: str

    def complete(self, system: str, turns: list[Turn]) -> ModelReply: ...


class BedrockConverseClient:
    def __init__(self, client: Any, model_id: str, region: str) -> None:
        self._client = client
        self.model_id = model_id
        self.region = region

    def complete(
        self, system: str, turns: list[Turn], schema: OutputSchema | None = None
    ) -> ModelReply:
        """`schema` defaults to the normalization output, so existing callers are unchanged."""
        key = (self.model_id, self.region)
        request: dict[str, Any] = {
            "modelId": self.model_id,
            "system": [{"text": system}],
            "messages": [{"role": t.role, "content": [{"text": t.text}]} for t in turns],
            "inferenceConfig": {"maxTokens": MAX_OUTPUT_TOKENS, "temperature": 0},
        }
        structured = _structured_support.get(key, True)
        try:
            if structured:
                try:
                    response = self._client.converse(**request, outputConfig=_output_config(schema))
                    _structured_support[key] = True
                except ClientError as error:
                    if not _rejects_structured_output(error):
                        raise
                    logger.info("Model has no structured output support; using plain JSON")
                    _structured_support[key] = structured = False
                    response = self._client.converse(**request)
            else:
                response = self._client.converse(**request)
        except (BotoCoreError, ClientError) as error:
            raise provider_error(error, "Bedrock") from error

        content = response["output"]["message"]["content"]
        usage = response.get("usage", {})
        return ModelReply(
            text="".join(block.get("text", "") for block in content),
            truncated=response.get("stopReason") == "max_tokens",
            input_tokens=usage.get("inputTokens"),
            output_tokens=usage.get("outputTokens"),
            structured=structured,
        )


def _output_config(schema: OutputSchema | None) -> dict[str, Any]:
    chosen = schema or OutputSchema("normalization", ModelOutput.model_json_schema())
    return {
        "textFormat": {
            "type": "json_schema",
            "structure": {
                "jsonSchema": {
                    "name": chosen.name,
                    "schema": json.dumps(chosen.json_schema),
                }
            },
        }
    }


def _rejects_structured_output(error: ClientError) -> bool:
    detail = error.response.get("Error", {})
    message = str(detail.get("Message", "")).lower()
    return detail.get("Code") == "ValidationException" and any(
        hint in message for hint in _UNSUPPORTED_HINTS
    )
