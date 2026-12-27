from fastapi import APIRouter

from app.config import get_settings
from app.schemas import ConfigResponse

router = APIRouter()


@router.get("/config", response_model=ConfigResponse)
async def public_config() -> ConfigResponse:
    settings = get_settings()
    enabled = bool(settings.supabase_url and settings.supabase_publishable_key)
    return ConfigResponse(
        supabase_url=settings.supabase_url or None,
        supabase_publishable_key=settings.supabase_publishable_key or None,
        supabase_enabled=enabled,
    )
