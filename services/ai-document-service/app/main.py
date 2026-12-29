"""FastAPI application factory for the internal AI document service."""

import logging

from fastapi import FastAPI

from app.api import bedrock, health, interpret, local, textract
from app.core.aws import has_aws_configuration
from app.core.config import AiMode, get_settings
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.core.request_context import RequestContextMiddleware


def create_app() -> FastAPI:
    settings = get_settings()  # fails fast on missing or weak configuration
    configure_logging(settings.log_level)

    app = FastAPI(title="InvoiceOps AI Document Service", version="0.1.0")
    # AWS_LIVE=no never reads or probes AWS credentials.
    app.state.aws_configured = (
        False if settings.mode is AiMode.LOCAL else has_aws_configuration(settings)
    )
    app.add_middleware(RequestContextMiddleware)
    register_error_handlers(app)
    for module in (health, textract, bedrock, interpret, local):
        app.include_router(module.router)

    logging.getLogger(__name__).info(
        "AI service ready mode=%s awsLive=%s awsConfigured=%s",
        settings.mode,
        settings.aws_live,
        app.state.aws_configured,
    )
    return app


app = create_app()
