"""Sarvam Bulbul v4 Flash text-to-speech client.

Docs: https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api
- Endpoint: POST https://api.sarvam.ai/text-to-speech
- Model: `bulbul:v4-flash` (requires v4 persona IDs formatted `<name>_<lang>_<style>`).
- Response: JSON with `audios: [base64_wav, ...]`.
"""

from __future__ import annotations

from typing import Any

import httpx

from app.config import Settings
from app.errors import AppError
from app.schemas import Language


async def synthesize_speech(
    *,
    settings: Settings,
    text: str,
    language: Language,
) -> str:
    """Return base64-encoded WAV audio from Sarvam Bulbul v4 Flash."""
    if not settings.sarvam_api_key:
        raise AppError(
            status_code=500,
            code="missing_api_key",
            message="SARVAM_API_KEY is not configured on the server.",
        )

    language_codes: dict[Language, str] = {
        "english": "en-IN",
        "hinglish": "hi-IN",
        "tamil": "ta-IN",
        "kannada": "kn-IN",
        "malayalam": "ml-IN",
    }
    speakers = {
        "english": settings.sarvam_tts_speaker_en,
        "hinglish": settings.sarvam_tts_speaker_hinglish,
        "tamil": settings.sarvam_tts_speaker_tamil,
        "kannada": settings.sarvam_tts_speaker_kannada,
        "malayalam": settings.sarvam_tts_speaker_malayalam,
    }
    language_code = language_codes[language]
    speaker = speakers[language]
    body = {
        "text": text,
        "language_code": language_code,
        "model": settings.sarvam_tts_model,
        "speaker": speaker,
        "output_audio_codec": "wav",
    }
    headers = {
        "api-subscription-key": settings.sarvam_api_key,
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(
            timeout=settings.sarvam_tts_timeout_seconds
        ) as client:
            resp = await client.post(
                settings.sarvam_tts_url, headers=headers, json=body
            )
    except httpx.TimeoutException as exc:
        raise AppError(
            status_code=504,
            code="tts_timeout",
            message="Spoken reply request timed out.",
        ) from exc
    except httpx.HTTPError as exc:
        raise AppError(
            status_code=502,
            code="tts_unavailable",
            message="Could not reach the spoken reply service.",
        ) from exc

    payload: Any
    try:
        payload = resp.json()
    except ValueError:
        payload = {}

    if resp.status_code >= 400:
        message = _extract_error_message(payload) or "Could not generate spoken reply."
        raise AppError(
            status_code=502 if resp.status_code >= 500 else 400,
            code="tts_failed",
            message=message,
        )

    audios = payload.get("audios") if isinstance(payload, dict) else None
    if (
        not isinstance(audios, list)
        or not audios
        or not isinstance(audios[0], str)
        or not audios[0].strip()
    ):
        raise AppError(
            status_code=502,
            code="invalid_tts_response",
            message="Spoken reply service returned an unexpected response.",
        )

    return audios[0]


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
