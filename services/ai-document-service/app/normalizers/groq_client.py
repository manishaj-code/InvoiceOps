"""Text-in, text-out model access: Groq's OpenAI-compatible chat completions (docs/34).

Uses the standard library only. JSON object mode is used; the reply is validated by the caller,
so no model-specific structured output support is assumed. Provider error bodies are never
logged or passed on, because they can repeat the text that was sent.
"""

import json
import logging
import urllib.error
import urllib.request
from collections.abc import Callable
from typing import Any

from app.core.errors import AppError
from app.normalizers.model_client import ModelReply, OutputSchema, Turn

logger = logging.getLogger(__name__)

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_REGION = "groq"  # recorded where a Bedrock call records its AWS region
_USER_AGENT = "invoiceops-ai-service"  # the default urllib agent can be refused at the edge

# Sends the request and returns the response body; replaced in tests.
Transport = Callable[[urllib.request.Request, float], bytes]


def _send(request: urllib.request.Request, timeout: float) -> bytes:
    with urllib.request.urlopen(request, timeout=timeout) as response:
        body: bytes = response.read()
    return body


class GroqClient:
    region = GROQ_REGION

    def __init__(
        self,
        api_key: str,
        model_id: str,
        timeout_seconds: float,
        max_output_tokens: int,
        transport: Transport = _send,
    ) -> None:
        self._api_key = api_key
        self.model_id = model_id
        self._timeout = timeout_seconds
        self._max_output_tokens = max_output_tokens
        self._transport = transport

    def complete(
        self, system: str, turns: list[Turn], schema: OutputSchema | None = None
    ) -> ModelReply:
        """`schema` is not sent: the instruction already describes the JSON to return."""
        payload: dict[str, Any] = {
            "model": self.model_id,
            "messages": [{"role": "system", "content": system}]
            + [{"role": turn.role, "content": turn.text} for turn in turns],
            "temperature": 0,
            "max_completion_tokens": self._max_output_tokens,
            "response_format": {"type": "json_object"},
        }
        if self.model_id.startswith("openai/gpt-oss"):
            payload["reasoning_effort"] = "low"  # classification needs little reasoning
        request = urllib.request.Request(
            GROQ_URL,
            data=json.dumps(payload).encode(),
            headers={
                "Authorization": f"Bearer {self._api_key}",
                "Content-Type": "application/json",
                "User-Agent": _USER_AGENT,
            },
            method="POST",
        )
        try:
            body = json.loads(self._transport(request, self._timeout))
            choice = body["choices"][0]
            text = choice["message"]["content"] or ""
            usage = body.get("usage") or {}
        except urllib.error.HTTPError as error:
            raise _refused(error.code) from None
        except (urllib.error.URLError, TimeoutError, OSError):
            raise _error("GROQ_UNAVAILABLE", 503, "Groq could not be reached", True) from None
        except (ValueError, KeyError, IndexError, TypeError):
            raise _error(
                "GROQ_BAD_RESPONSE", 502, "Groq returned an unreadable reply", False
            ) from None
        return ModelReply(
            text=text,
            truncated=choice.get("finish_reason") == "length",
            input_tokens=usage.get("prompt_tokens"),
            output_tokens=usage.get("completion_tokens"),
            structured=False,
        )


def _error(code: str, status: int, message: str, retryable: bool) -> AppError:
    return AppError(code, status, message, {"retryable": retryable})


def _refused(status: int) -> AppError:
    logger.warning("Groq refused a request status=%d", status)
    if status == 429:
        return _error("GROQ_RATE_LIMITED", 429, "The Groq rate limit was reached", True)
    if status in (401, 403):
        return _error("GROQ_AUTH_FAILED", 503, "Groq did not accept the API key", False)
    if status >= 500:
        return _error("GROQ_UNAVAILABLE", 503, "Groq is unavailable", True)
    return _error("GROQ_REQUEST_REJECTED", 502, "Groq rejected the request", False)
