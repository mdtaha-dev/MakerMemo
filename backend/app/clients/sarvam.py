import json
from typing import Any

import httpx

from app.config import Settings
from app.errors import AppError


async def transcribe_audio(
    *,
    settings: Settings,
    filename: str,
    content_type: str,
    data: bytes,
) -> str:
    if not settings.sarvam_api_key:
        raise AppError(
            status_code=500,
            code="missing_api_key",
            message="SARVAM_API_KEY is not configured on the server.",
        )

    headers = {"api-subscription-key": settings.sarvam_api_key}
    form = {
        "model": "saaras:v4",
        "mode": settings.sarvam_stt_mode,
        # Saaras v4 REST API expects a JSON-encoded array in one multipart field.
        "keyterms": json.dumps(settings.sarvam_keyterms),
    }
    files = {"file": (filename, data, content_type)}

    try:
        async with httpx.AsyncClient(timeout=settings.sarvam_timeout_seconds) as client:
            resp = await client.post(
                settings.sarvam_stt_url, headers=headers, data=form, files=files
            )
    except httpx.TimeoutException as exc:
        raise AppError(
            status_code=504,
            code="upstream_timeout",
            message="Transcription request to Sarvam timed out.",
        ) from exc
    except httpx.HTTPError as exc:
        raise AppError(
            status_code=502,
            code="upstream_unavailable",
            message="Could not reach the transcription service.",
        ) from exc

    payload: dict[str, Any]
    try:
        payload = resp.json()
    except ValueError:
        payload = {"message": resp.text}

    if resp.status_code >= 400:
        message = _extract_error_message(payload) or "Transcription failed."
        raise AppError(
            status_code=502 if resp.status_code >= 500 else 400,
            code="transcription_failed",
            message=message,
        )

    transcript = payload.get("transcript")
    if not isinstance(transcript, str):
        raise AppError(
            status_code=502,
            code="invalid_upstream_response",
            message="Transcription service returned an unexpected response.",
        )

    return transcript


def _extract_error_message(payload: Any) -> str | None:
    if isinstance(payload, dict):
        for key in ("message", "error", "detail"):
            value = payload.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
            if isinstance(value, dict):
                nested = value.get("message")
                if isinstance(nested, str) and nested.strip():
                    return nested.strip()
    return None
