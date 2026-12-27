"""Minimal Supabase client using the user's access token.

The backend never uses a service-role key. It verifies the token with Supabase
Auth and forwards the same token to PostgREST so RLS policies apply.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

import httpx

from app.config import Settings
from app.errors import AppError

_TIMEOUT = 15.0


def _require_supabase(settings: Settings) -> tuple[str, str]:
    if not settings.supabase_url or not settings.supabase_publishable_key:
        raise AppError(
            status_code=503,
            code="supabase_not_configured",
            message="Sign-in is not configured on this server.",
        )
    return settings.supabase_url, settings.supabase_publishable_key


def _auth_headers(settings: Settings, access_token: str) -> dict[str, str]:
    _, anon = _require_supabase(settings)
    return {
        "apikey": anon,
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }


async def get_auth_user(*, settings: Settings, access_token: str) -> dict[str, Any]:
    base, _ = _require_supabase(settings)
    url = f"{base}/auth/v1/user"
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.get(url, headers=_auth_headers(settings, access_token))
    except httpx.HTTPError as exc:
        raise AppError(502, "supabase_unavailable", "Could not reach the sign-in service.") from exc

    if resp.status_code in (401, 403):
        raise AppError(401, "invalid_token", "Your session is invalid. Please sign in again.")
    if resp.status_code >= 400:
        raise AppError(502, "supabase_error", "Could not verify your session.")
    data = _json(resp)
    if not isinstance(data, dict) or not isinstance(data.get("id"), str):
        raise AppError(502, "supabase_error", "Could not verify your session.")
    return data


async def rest(
    *,
    settings: Settings,
    access_token: str,
    method: str,
    path: str,
    params: dict[str, str] | None = None,
    body: Any = None,
    prefer: str | None = None,
) -> Any:
    base, _ = _require_supabase(settings)
    url = f"{base}/rest/v1/{path.lstrip('/')}"
    headers = _auth_headers(settings, access_token)
    if prefer:
        headers["Prefer"] = prefer
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.request(method, url, headers=headers, params=params, json=body)
    except httpx.HTTPError as exc:
        raise AppError(502, "supabase_unavailable", "Could not reach the data service.") from exc

    if resp.status_code in (401, 403):
        raise AppError(401, "invalid_token", "Your session is invalid. Please sign in again.")
    if resp.status_code == 404:
        # PostgREST returns 404 for missing rows with single-object prefer in some cases; treat as not found.
        raise AppError(404, "not_found", "The requested item was not found.")
    if resp.status_code >= 400:
        raise _rest_error(resp)

    if resp.status_code == 204 or not resp.content:
        return None
    return _json(resp)


def _json(resp: httpx.Response) -> Any:
    try:
        return resp.json()
    except ValueError as exc:
        raise AppError(502, "supabase_error", "The data service returned an unexpected response.") from exc


def _rest_error(resp: httpx.Response) -> AppError:
    payload = None
    try:
        payload = resp.json()
    except ValueError:
        payload = None
    message = None
    code = None
    if isinstance(payload, dict):
        message = payload.get("message") or payload.get("error_description") or payload.get("hint")
        code = payload.get("code")
    # Unique/constraint violations
    if resp.status_code == 409:
        return AppError(409, "conflict", str(message) if message else "This item already exists.")
    if resp.status_code == 400:
        return AppError(400, "bad_request", str(message) if message else "The request was not valid.")
    return AppError(502, "supabase_error", "The data service could not complete the request.")
