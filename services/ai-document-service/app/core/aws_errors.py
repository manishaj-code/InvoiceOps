"""Classifies AWS SDK failures as retryable or not.

Provider messages can quote bucket names or ARNs and the backend shows job errors to users,
so only the provider's error code is passed on.
"""

import logging

from botocore.exceptions import BotoCoreError, ClientError, NoCredentialsError

from app.core.errors import AppError

logger = logging.getLogger(__name__)

RETRYABLE_CODES = frozenset(
    {
        "InternalError",
        "InternalServerError",
        "LimitExceededException",
        "ProvisionedThroughputExceededException",
        "RequestTimeout",
        "ServiceUnavailable",
        "SlowDown",
        "ThrottlingException",
    }
)


def provider_error(exc: BotoCoreError | ClientError, provider: str) -> AppError:
    if isinstance(exc, ClientError):
        code = str(exc.response.get("Error", {}).get("Code", "Unknown"))
        status = exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode", 0)
        retryable = code in RETRYABLE_CODES or status >= 500
    else:
        # Anything else raised by botocore itself is a transport problem (timeouts, DNS).
        code = type(exc).__name__
        retryable = not isinstance(exc, NoCredentialsError)

    logger.warning("%s call failed code=%s retryable=%s", provider, code, retryable)
    details = {"retryable": retryable, "provider": provider, "providerCode": code}
    if retryable:
        return AppError(
            "PROVIDER_UNAVAILABLE", 503, f"{provider} is temporarily unavailable ({code})", details
        )
    return AppError("PROVIDER_REJECTED", 422, f"{provider} rejected the request ({code})", details)
