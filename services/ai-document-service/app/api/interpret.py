"""Internal question-reading route (docs/09, docs/33)."""

from fastapi import APIRouter, Depends

from app.core.security import require_internal_secret
from app.normalizers.interpreter import interpret
from app.schemas.interpret import InterpretRequest, InterpretResponse
from app.services.interpreter_provider import Interpreter, get_interpreter

router = APIRouter(
    prefix="/internal/bedrock",
    tags=["bedrock"],
    dependencies=[Depends(require_internal_secret)],
)


@router.post("/interpret", response_model=InterpretResponse)
def interpret_question(
    request: InterpretRequest, interpreter: Interpreter = Depends(get_interpreter)
) -> InterpretResponse:
    return InterpretResponse(
        providerMode=interpreter.provider_mode,
        interpretation=interpret(request, interpreter.client),
    )
