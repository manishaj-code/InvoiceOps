from typing import Literal

from pydantic import BaseModel

from app.core.config import AiMode


class HealthResponse(BaseModel):
    status: str
    mode: AiMode
    awsConfigured: bool
    bedrockModelConfigured: bool
    awsLive: bool  # the AWS pipeline is the one in force
    questionModel: Literal["bedrock", "groq"] | None  # who reads typed questions
