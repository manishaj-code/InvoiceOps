"""Chooses the normalization model from AI_MODE. Live mode never falls back to demo."""

from dataclasses import dataclass

from botocore.config import Config
from fastapi import Depends

from app.core.aws import create_client, has_aws_configuration
from app.core.config import AiMode, Settings, get_settings
from app.core.errors import AppError
from app.normalizers.demo_client import DemoModelClient
from app.normalizers.model_client import BedrockConverseClient, ModelClient
from app.schemas.expense import ProviderMode


@dataclass(frozen=True)
class Normalizer:
    provider_mode: ProviderMode
    client: ModelClient


def get_normalizer(settings: Settings = Depends(get_settings)) -> Normalizer:
    if settings.mode is AiMode.LOCAL:
        raise AppError(
            "AWS_DISABLED", 409, "AWS processing is disabled (AWS_LIVE=no)", {"retryable": False}
        )
    if settings.mode is AiMode.DEMO:
        return Normalizer(ProviderMode.DEMO, DemoModelClient())

    region = settings.bedrock_region or settings.aws_region
    if not (settings.bedrock_model_id and region and has_aws_configuration(settings)):
        raise AppError(
            "BEDROCK_NOT_CONFIGURED",
            503,
            "Normalization needs AWS region, credentials and BEDROCK_MODEL_ID",
            {"retryable": False},
        )
    config = Config(
        retries={"max_attempts": settings.bedrock_max_retries + 1, "mode": "standard"},
        connect_timeout=10,
        read_timeout=settings.bedrock_timeout_seconds,
    )
    client = create_client("bedrock-runtime", settings, region=region, config=config)
    return Normalizer(
        ProviderMode.LIVE, BedrockConverseClient(client, settings.bedrock_model_id, region)
    )
