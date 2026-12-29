"""Internal normalization route (docs/09, docs/12)."""

from fastapi import APIRouter, Depends

from app.core.security import require_internal_secret
from app.normalizers.bedrock_normalizer import normalize
from app.schemas.normalization import NormalizeRequest, NormalizeResponse
from app.services.normalizer_provider import Normalizer, get_normalizer

router = APIRouter(
    prefix="/internal/bedrock",
    tags=["bedrock"],
    dependencies=[Depends(require_internal_secret)],
)


@router.post("/normalize", response_model=NormalizeResponse)
def normalize_expense(
    request: NormalizeRequest, normalizer: Normalizer = Depends(get_normalizer)
) -> NormalizeResponse:
    return NormalizeResponse(
        providerMode=normalizer.provider_mode,
        normalization=normalize(request, normalizer.client),
    )
