from __future__ import annotations

from dataclasses import dataclass

from fastapi import Depends, Request

from app.clients import supabase as supabase_client
from app.config import Settings, get_settings
from app.errors import AppError


@dataclass(frozen=True)
class AuthContext:
    user_id: str
    email: str | None
    access_token: str


def _bearer_token(request: Request) -> str:
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        raise AppError(401, "missing_token", "Please sign in to continue.")
    token = header.split(" ", 1)[1].strip()
    if not token:
        raise AppError(401, "missing_token", "Please sign in to continue.")
    return token


async def require_user(
    request: Request, settings: Settings = Depends(get_settings)
) -> AuthContext:
    token = _bearer_token(request)
    user = await supabase_client.get_auth_user(settings=settings, access_token=token)
    user_id = user.get("id")
    if not isinstance(user_id, str) or not user_id:
        raise AppError(401, "invalid_token", "Your session is invalid. Please sign in again.")
    email = user.get("email")
    return AuthContext(
        user_id=user_id,
        email=email if isinstance(email, str) else None,
        access_token=token,
    )
