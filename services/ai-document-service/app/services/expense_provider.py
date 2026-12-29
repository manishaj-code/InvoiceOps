"""Chooses the extraction provider from AI_MODE. Live mode never falls back to demo."""

from fastapi import Depends

from app.core.aws import create_client, has_aws_configuration
from app.core.config import AiMode, Settings, get_settings
from app.core.errors import AppError
from app.extractors.demo_adapter import DemoExpenseProvider
from app.extractors.live_provider import LiveExpenseProvider
from app.extractors.provider import ExpenseProvider
from app.extractors.textract_client import TextractClient
from app.services.staging import S3Staging


def get_expense_provider(settings: Settings = Depends(get_settings)) -> ExpenseProvider:
    if settings.mode is AiMode.LOCAL:
        raise AppError(
            "AWS_DISABLED", 409, "AWS processing is disabled (AWS_LIVE=no)", {"retryable": False}
        )
    if settings.mode is AiMode.DEMO:
        return DemoExpenseProvider()
    if not (settings.textract_s3_bucket and has_aws_configuration(settings)):
        raise AppError(
            "AWS_NOT_CONFIGURED",
            503,
            "Live extraction needs AWS region, credentials and TEXTRACT_S3_BUCKET",
            {"retryable": False},
        )
    return LiveExpenseProvider(
        TextractClient(create_client("textract", settings)),
        S3Staging(create_client("s3", settings), settings.textract_s3_bucket),
    )
