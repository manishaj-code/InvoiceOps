"""Environment configuration, validated at boot."""

from enum import StrEnum
from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

MIN_SECRET_LENGTH = 32


def _env_files() -> tuple[Path, ...]:
    """The repo-root `.env` for local runs; containers receive real environment variables."""
    parents = Path(__file__).resolve().parents
    return (parents[4] / ".env",) if len(parents) > 4 else ()


class AiMode(StrEnum):
    LIVE = "live"
    DEMO = "demo"
    LOCAL = "local"  # AWS_LIVE=no: in-memory local pipeline, no AWS (docs/31)


class AwsLive(StrEnum):
    YES = "yes"
    NO = "no"


class LlmProvider(StrEnum):
    GROQ = "groq"
    NONE = "none"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_env_files(),
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
    )

    internal_service_secret: SecretStr = Field(min_length=MIN_SECRET_LENGTH)
    # Unset: the pre-existing AI_MODE (live | demo) decides. yes: AWS pipeline. no: local
    # pipeline. Anything else fails at boot. When set, AI_MODE is ignored (docs/31).
    aws_live: AwsLive | None = None
    ai_mode: AiMode = AiMode.DEMO
    log_level: str = "INFO"

    aws_region: str | None = None
    bedrock_region: str | None = None
    aws_access_key_id: SecretStr | None = None
    aws_secret_access_key: SecretStr | None = None
    aws_session_token: SecretStr | None = None
    textract_s3_bucket: str | None = None
    bedrock_model_id: str | None = None
    bedrock_timeout_seconds: int = Field(default=30, gt=0)
    bedrock_max_retries: int = Field(default=3, ge=0)

    # Groq (docs/34). Unset: used when GROQ_API_KEY is set and the AWS pipeline is not in force.
    # `none` switches it off even with a key, which tests rely on.
    llm_provider: LlmProvider | None = None
    groq_api_key: SecretStr | None = None
    groq_model: str = "openai/gpt-oss-120b"
    groq_timeout_seconds: int = Field(default=15, gt=0)

    # Local pipeline limits (AWS_LIVE=no). Defaults validated by the Phase 10 spike.
    local_max_pages: int = Field(default=10, ge=1)
    local_extract_timeout_seconds: int = Field(default=120, gt=0)
    local_max_concurrency: int = Field(default=1, ge=1)
    local_max_document_bytes: int = Field(default=10 * 1024 * 1024, gt=0)
    local_max_image_pixels: int = Field(default=40_000_000, gt=0)
    local_render_dpi: int = Field(default=200, ge=72, le=400)

    @field_validator("aws_live", mode="before")
    @classmethod
    def _normalise_aws_live(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @property
    def mode(self) -> AiMode:
        """The pipeline in force: AWS_LIVE decides when set, otherwise AI_MODE."""
        if self.aws_live is AwsLive.NO:
            return AiMode.LOCAL
        if self.aws_live is AwsLive.YES:
            return AiMode.LIVE
        return self.ai_mode

    @property
    def groq_enabled(self) -> bool:
        """The AWS pipeline keeps Bedrock; otherwise a key turns Groq on."""
        return (
            self.mode is not AiMode.LIVE
            and self.llm_provider is not LlmProvider.NONE
            and self.groq_api_key is not None
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()  # values come from the environment
