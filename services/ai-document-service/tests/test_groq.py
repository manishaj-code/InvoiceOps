"""Groq client and provider choice. No test makes a network call."""

import json
import urllib.error
import urllib.request

import pytest

from app.core.errors import AppError
from app.normalizers.groq_client import GROQ_URL, GroqClient, Transport
from app.normalizers.model_client import Turn
from app.schemas.expense import ProviderMode
from app.services.interpreter_provider import get_interpreter
from tests.conftest import make_settings

KEY = "gsk_test_not_a_real_key"


def reply(text: str, finish: str = "stop") -> bytes:
    return json.dumps(
        {
            "choices": [{"message": {"content": text}, "finish_reason": finish}],
            "usage": {"prompt_tokens": 12, "completion_tokens": 3},
        }
    ).encode()


def client(transport: Transport) -> GroqClient:
    return GroqClient(KEY, "openai/gpt-oss-120b", 5, 1000, transport)


def test_sends_an_openai_style_json_request() -> None:
    sent: list[urllib.request.Request] = []

    def transport(request: urllib.request.Request, timeout: float) -> bytes:
        sent.append(request)
        return reply('{"intent": null}')

    result = client(transport).complete("system text", [Turn("user", "hello")])

    assert sent[0].full_url == GROQ_URL
    assert sent[0].get_header("Authorization") == f"Bearer {KEY}"
    assert isinstance(sent[0].data, bytes)
    body = json.loads(sent[0].data)
    assert body["messages"] == [
        {"role": "system", "content": "system text"},
        {"role": "user", "content": "hello"},
    ]
    assert body["response_format"] == {"type": "json_object"}
    assert body["max_completion_tokens"] == 1000
    assert body["temperature"] == 0
    assert (result.text, result.truncated) == ('{"intent": null}', False)
    assert (result.input_tokens, result.output_tokens) == (12, 3)


def test_reports_a_cut_off_reply() -> None:
    result = client(lambda r, t: reply("{", "length")).complete("s", [Turn("user", "q")])
    assert result.truncated


@pytest.mark.parametrize(
    ("status", "code", "retryable"),
    [
        (429, "GROQ_RATE_LIMITED", True),
        (401, "GROQ_AUTH_FAILED", False),
        (503, "GROQ_UNAVAILABLE", True),
        (400, "GROQ_REQUEST_REJECTED", False),
    ],
)
def test_classifies_refusals_without_repeating_the_key(
    status: int, code: str, retryable: bool
) -> None:
    def transport(request: urllib.request.Request, timeout: float) -> bytes:
        raise urllib.error.HTTPError(GROQ_URL, status, "secret detail", {}, None)  # type: ignore[arg-type]

    with pytest.raises(AppError) as caught:
        client(transport).complete("s", [Turn("user", "q")])

    assert caught.value.code == code
    assert caught.value.details == {"retryable": retryable}
    assert KEY not in caught.value.message and "secret detail" not in caught.value.message


@pytest.mark.parametrize(
    ("outcome", "code"),
    [
        (urllib.error.URLError("no route"), "GROQ_UNAVAILABLE"),
        (TimeoutError(), "GROQ_UNAVAILABLE"),
        (b"<html>", "GROQ_BAD_RESPONSE"),
        (b'{"choices": []}', "GROQ_BAD_RESPONSE"),
    ],
)
def test_reports_an_unreachable_or_unreadable_service(
    outcome: bytes | Exception, code: str
) -> None:
    def transport(request: urllib.request.Request, timeout: float) -> bytes:
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    with pytest.raises(AppError) as caught:
        client(transport).complete("s", [Turn("user", "q")])

    assert caught.value.code == code


@pytest.mark.parametrize(
    ("overrides", "mode"),
    [({"aws_live": "no"}, ProviderMode.LOCAL), ({"ai_mode": "demo"}, ProviderMode.DEMO)],
)
def test_a_key_turns_groq_on_when_aws_is_off(
    overrides: dict[str, object], mode: ProviderMode
) -> None:
    interpreter = get_interpreter(make_settings(groq_api_key=KEY, llm_provider="groq", **overrides))
    assert isinstance(interpreter.client, GroqClient)
    assert interpreter.provider_mode is mode


@pytest.mark.parametrize(
    "overrides",
    [
        {"aws_live": "no"},
        {"aws_live": "no", "groq_api_key": KEY, "llm_provider": "none"},
    ],
)
def test_local_mode_without_groq_still_refuses(overrides: dict[str, object]) -> None:
    with pytest.raises(AppError) as caught:
        get_interpreter(make_settings(**overrides))
    assert caught.value.code == "AWS_DISABLED"


def test_the_aws_pipeline_keeps_bedrock() -> None:
    assert not make_settings(aws_live="yes", groq_api_key=KEY, llm_provider="groq").groq_enabled
