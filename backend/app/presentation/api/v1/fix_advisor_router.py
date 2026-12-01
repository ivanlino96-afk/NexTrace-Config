from fastapi import APIRouter, Depends

from ....data.repositories.vault_fix_repository import VaultFixRepository
from ....data.llm import anthropic_client
from ....usecases.fix_advisor_usecases import FixAdvisorUseCase
from ....presentation.schemas.fix_advisor_schemas import (
    FixRecommendRequest, FixRecommendResponse, RecordSuccessRequest, RecordSuccessResponse,
    FixAdvisorStatusResponse,
)
from .endpoints import handle_exception

router = APIRouter()


def get_fix_advisor_usecase() -> FixAdvisorUseCase:
    return FixAdvisorUseCase(VaultFixRepository())


@router.post("/recommend", response_model=FixRecommendResponse)
def recommend(
    req: FixRecommendRequest,
    use_case: FixAdvisorUseCase = Depends(get_fix_advisor_usecase),
):
    try:
        rec = use_case.recommend(
            code=req.code,
            variant=req.variant,
            station_op=req.station_op,
            raw_context=req.raw_context,
            db_name=req.db_name,
        )
        return FixRecommendResponse(
            code=rec.code,
            variant=rec.variant,
            summary=rec.summary,
            steps=rec.steps,
            suggested_sql=rec.suggested_sql,
            confidence_source=rec.confidence_source,
        )
    except Exception as e:
        handle_exception(e)


@router.post("/record-success", response_model=RecordSuccessResponse)
def record_success(
    req: RecordSuccessRequest,
    use_case: FixAdvisorUseCase = Depends(get_fix_advisor_usecase),
):
    try:
        use_case.record_success(req.code, req.variant)
        return RecordSuccessResponse(recorded=True)
    except Exception as e:
        handle_exception(e)


@router.get("/status", response_model=FixAdvisorStatusResponse)
def status():
    return FixAdvisorStatusResponse(llm_available=anthropic_client.is_available())
