"""Chooses the model that reads questions: Bedrock on the AWS pipeline, otherwise Groq.

Without Groq (no key, or LLM_PROVIDER=none), local mode answers AWS_DISABLED and demo mode
INTERPRETER_UNAVAILABLE, and the caller falls back to its own rule-based reading. Neither of
those paths makes any AWS call or credential lookup.
"""

from dataclasses import dataclass

from fastapi import Depends

from app.core.config import AiMode, Settings, get_settings
from app.core.errors import AppError
from app.normalizers.groq_client import GroqClient
from app.normalizers.interpreter import SchemaModel
from app.normalizers.model_client import BedrockConverseClient
from app.schemas.expense import ProviderMode
from app.services.normalizer_provider import get_normalizer

# Small on purpose: Groq counts the requested output against its per-minute token limit.
MAX_INTERPRET_TOKENS = 1000


@dataclass(frozen=True)
class Interpreter:
    provider_mode: ProviderMode
    client: SchemaModel


def get_interpreter(settings: Settings = Depends(get_settings)) -> Interpreter:
    if settings.groq_enabled and settings.groq_api_key is not None:
        client = GroqClient(
            settings.groq_api_key.get_secret_value(),
            settings.groq_model,
            settings.groq_timeout_seconds,
            MAX_INTERPRET_TOKENS,
        )
        mode = ProviderMode.LOCAL if settings.mode is AiMode.LOCAL else ProviderMode.DEMO
        return Interpreter(mode, client)
    normalizer = get_normalizer(settings)  # refuses local mode; checks live configuration
    if not isinstance(normalizer.client, BedrockConverseClient):
        raise AppError(
            "INTERPRETER_UNAVAILABLE",
            409,
            "No language model is available in demo mode",
            {"retryable": False},
        )
    return Interpreter(normalizer.provider_mode, normalizer.client)
