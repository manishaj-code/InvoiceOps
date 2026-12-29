"""AWS configuration detection and client creation.

"Configured" never means a live call has succeeded.
"""

from typing import Any

import boto3
from botocore.config import Config

from app.core.config import Settings

# Bounded SDK-level retries; the backend worker owns the longer retry schedule.
_CLIENT_CONFIG = Config(
    retries={"max_attempts": 3, "mode": "standard"}, connect_timeout=10, read_timeout=60
)


def has_aws_configuration(settings: Settings) -> bool:
    """True when a region and some credential source (env keys, profile or IAM role) exist."""
    if not settings.aws_region:
        return False
    if settings.aws_access_key_id and settings.aws_secret_access_key:
        return True
    return boto3.Session().get_credentials() is not None


def create_client(
    service: str, settings: Settings, region: str | None = None, config: Config | None = None
) -> Any:
    """Keys read from `.env` are not in the process environment, so they are passed explicitly.
    Without them boto3 uses its default chain (profile, IAM role)."""
    credentials: dict[str, str] = {}
    if settings.aws_access_key_id and settings.aws_secret_access_key:
        credentials["aws_access_key_id"] = settings.aws_access_key_id.get_secret_value()
        credentials["aws_secret_access_key"] = settings.aws_secret_access_key.get_secret_value()
        if settings.aws_session_token:
            credentials["aws_session_token"] = settings.aws_session_token.get_secret_value()
    return boto3.client(
        service,
        region_name=region or settings.aws_region,
        config=config or _CLIENT_CONFIG,
        **credentials,
    )
