from fastapi import APIRouter, Depends

from app.auth import AuthContext, require_user
from app.clients import supabase as sb
from app.config import get_settings
from app.errors import AppError
from app.schemas import Profile, ProfileUpdateRequest

router = APIRouter(dependencies=[Depends(require_user)])


def _row_to_profile(row: dict, *, email: str | None) -> Profile:
    return Profile(
        id=str(row.get("id", "")),
        email=email,
        display_name=row.get("display_name") if isinstance(row.get("display_name"), str) else None,
        role=row.get("role") if isinstance(row.get("role"), str) else None,
        language=row.get("language") or "english",
        tone=row.get("tone") or "natural",
    )


async def _ensure_profile(auth: AuthContext) -> dict:
    settings = get_settings()
    rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="GET",
        path="profiles",
        params={"select": "*", "id": f"eq.{auth.user_id}", "limit": "1"},
    )
    if isinstance(rows, list) and rows:
        row = rows[0]
        if isinstance(row, dict):
            return row
    # Create default profile on first sign-in.
    created = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="POST",
        path="profiles",
        params={"select": "*"},
        body={
            "id": auth.user_id,
            "display_name": None,
            "role": None,
            "language": "english",
            "tone": "natural",
        },
        prefer="return=representation",
    )
    if isinstance(created, list) and created and isinstance(created[0], dict):
        return created[0]
    if isinstance(created, dict):
        return created
    raise AppError(502, "supabase_error", "Could not create your profile.")


@router.get("/me", response_model=Profile)
async def get_me(auth: AuthContext = Depends(require_user)) -> Profile:
    row = await _ensure_profile(auth)
    return _row_to_profile(row, email=auth.email)


@router.put("/me", response_model=Profile)
async def update_me(
    payload: ProfileUpdateRequest, auth: AuthContext = Depends(require_user)
) -> Profile:
    settings = get_settings()
    await _ensure_profile(auth)
    rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="PATCH",
        path="profiles",
        params={"select": "*", "id": f"eq.{auth.user_id}"},
        body={
            "display_name": payload.display_name.strip() if isinstance(payload.display_name, str) else None,
            "role": payload.role.strip() if isinstance(payload.role, str) else None,
            "language": payload.language,
            "tone": payload.tone,
        },
        prefer="return=representation",
    )
    row = rows[0] if isinstance(rows, list) and rows and isinstance(rows[0], dict) else None
    if not row:
        raise AppError(404, "not_found", "Profile not found.")
    return _row_to_profile(row, email=auth.email)
