"""Service-to-service authentication for internal routes."""

import hmac

from fastapi import Depends, Header

from app.core.config import Settings, get_settings
from app.core.errors import AppError


def require_internal_secret(
    x_internal_secret: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> None:
    expected = settings.internal_service_secret.get_secret_value().encode()
    provided = (x_internal_secret or "").encode()
    if not hmac.compare_digest(provided, expected):
        raise AppError("UNAUTHENTICATED", 401, "Invalid or missing internal service secret")
