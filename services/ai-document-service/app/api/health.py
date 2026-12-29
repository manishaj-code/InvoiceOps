from fastapi import APIRouter, Depends, Request

from app.core.config import AiMode, Settings, get_settings
from app.schemas.health import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health(request: Request, settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Liveness plus configuration flags. No AWS call is made and no values are exposed."""
    return HealthResponse(
        status="ok",
        mode=settings.mode,
        awsConfigured=request.app.state.aws_configured,
        bedrockModelConfigured=bool(settings.bedrock_model_id)
        and settings.mode is not AiMode.LOCAL,
        awsLive=settings.mode is AiMode.LIVE,
        questionModel=(
            "bedrock" if settings.mode is AiMode.LIVE else "groq" if settings.groq_enabled else None
        ),
    )
