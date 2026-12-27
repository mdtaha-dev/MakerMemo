from fastapi import APIRouter, Depends

from app.clients.sarvam_chat import generate_raw_completion
from app.config import get_settings
from app.rate_limit import enforce_rate_limit
from app.schemas import GenerateRequest, GenerateResponse
from app.services.drafts import build_drafts

router = APIRouter(dependencies=[Depends(enforce_rate_limit)])


@router.post("/generate", response_model=GenerateResponse)
async def generate_content(payload: GenerateRequest) -> GenerateResponse:
    settings = get_settings()
    raw = await generate_raw_completion(settings=settings, request=payload)
    response = build_drafts(raw, payload)
    return response
