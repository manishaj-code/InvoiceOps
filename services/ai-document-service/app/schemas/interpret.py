"""Contracts of `POST /internal/bedrock/interpret` (docs/33).

The caller owns the list of intents. The model may only choose one of them, so it can never
invent an action, and it never receives invoice text, bank narrations or any amount.
"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.expense import ProviderMode

MAX_QUESTION_CHARS = 500
MAX_HISTORY_TURNS = 6
MAX_ENTITIES = 10
MAX_INTENTS = 40
MAX_PARAM_CHARS = 100


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class IntentSpec(_Strict):
    name: str = Field(min_length=1, max_length=60, pattern=r"^[a-z][a-z0-9_]*$")
    description: str = Field(min_length=1, max_length=300)
    # Parameter name -> what it holds. Values are always short text.
    params: dict[str, str] = Field(default_factory=dict)


class HistoryTurn(_Strict):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=MAX_QUESTION_CHARS)


class InterpretRequest(_Strict):
    question: str = Field(min_length=1, max_length=MAX_QUESTION_CHARS)
    history: list[HistoryTurn] = Field(default_factory=list, max_length=MAX_HISTORY_TURNS)
    # Short labels the caller already resolved ("the invoice INV-1 in this upload").
    entities: list[str] = Field(default_factory=list, max_length=MAX_ENTITIES)
    intents: list[IntentSpec] = Field(min_length=1, max_length=MAX_INTENTS)


class InterpretOutput(_Strict):
    """What the model returns: one intent, or a question to ask the user."""

    intent: str | None = None
    params: dict[str, str] = Field(default_factory=dict)
    clarification: str | None = Field(default=None, max_length=300)


class InterpretMeta(_Strict):
    modelId: str
    region: str
    promptVersion: str
    latencyMs: int


class InterpretResult(_Strict):
    intent: str | None
    params: dict[str, str]
    clarification: str | None
    meta: InterpretMeta


class InterpretResponse(_Strict):
    providerMode: ProviderMode
    interpretation: InterpretResult
