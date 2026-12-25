from fastapi import APIRouter

from app.clients.sarvam_chat import generate_raw_completion
from app.config import get_settings
from app.schemas import GenerateRequest, GenerateResponse
from app.services.drafts import build_drafts

router = APIRouter()


@router.post("/generate", response_model=GenerateResponse)
async def generate_content(payload: GenerateRequest) -> GenerateResponse:
    settings = get_settings()
    raw = await generate_raw_completion(settings=settings, request=payload)
    return build_drafts(raw, payload)
