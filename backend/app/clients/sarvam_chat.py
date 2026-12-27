"""Sarvam 105B chat completions client for structured draft generation.

Docs: https://docs.sarvam.ai/api/api-guides-tutorials/chat-completion/overview
- `sarvam-105b` has thinking on by default (`reasoning_effort="low"`). Reasoning
  tokens count against `max_tokens`, so a low budget can leave `content` empty.
  We explicitly pass `reasoning_effort: None` to disable thinking, put a bounded
  `max_tokens`, and reject `finish_reason == "length"` responses.
- Auth failures return 403, empty credits 402, overload 503 (retryable).
"""

import json
from collections.abc import Callable

import httpx
from pydantic import ValidationError

from app.config import Settings
from app.errors import AppError
from app.prompts import RESPONSE_FORMAT, build_messages, build_rewrite_messages
from app.schemas import GenerateRequest, RawCompletion, RewriteRequest


class _RetryableClientError(Exception):
    """Internal signal that the call should be retried once."""


class _UnacceptableDraftError(_RetryableClientError):
    """Model output passed schema validation but failed a content check."""


HINGLISH_COPY_ERROR = (
    "Couldn't write an English post from that Hinglish transcript. Please try again."
)


async def generate_raw_completion(
    *,
    settings: Settings,
    request: GenerateRequest,
    is_acceptable: Callable[[RawCompletion], bool] | None = None,
) -> RawCompletion:
    return await _generate_raw_completion_with_messages(
        settings=settings,
        messages=build_messages(request),
        is_acceptable=is_acceptable,
    )


async def generate_raw_rewrite(
    *,
    settings: Settings,
    request: RewriteRequest,
    is_acceptable: Callable[[RawCompletion], bool] | None = None,
) -> RawCompletion:
    return await _generate_raw_completion_with_messages(
        settings=settings,
        messages=build_rewrite_messages(request),
        is_acceptable=is_acceptable,
    )


async def _generate_raw_completion_with_messages(
    *,
    settings: Settings,
    messages: list[dict[str, str]],
    is_acceptable: Callable[[RawCompletion], bool] | None,
) -> RawCompletion:
    if not settings.sarvam_api_key:
        raise AppError(
            status_code=500,
            code="missing_api_key",
            message="SARVAM_API_KEY is not configured on the server.",
        )

    body = {
        "model": "sarvam-105b",
        "messages": messages,
        "response_format": RESPONSE_FORMAT,
        "max_tokens": settings.sarvam_chat_max_tokens,
        # null disables thinking on sarvam-105b so reasoning cannot eat the budget.
        "reasoning_effort": None,
        "temperature": 0.4,
        "n": 1,
    }
    headers = {
        "api-subscription-key": settings.sarvam_api_key,
        "Content-Type": "application/json",
    }

    attempts = max(1, min(settings.sarvam_chat_max_attempts, 2))
    last_error: AppError | None = None

    for attempt in range(attempts):
        try:
            content = await _post_once(
                settings=settings, headers=headers, body=body
            )
            payload = json.loads(content)
            result = RawCompletion.model_validate(payload)
            if is_acceptable is not None and not is_acceptable(result):
                raise _UnacceptableDraftError(HINGLISH_COPY_ERROR)
            return result
        except _UnacceptableDraftError as exc:
            last_error = AppError(
                status_code=502,
                code="language_mismatch",
                message=str(exc),
            )
        except _RetryableClientError as exc:
            last_error = AppError(
                status_code=502,
                code="invalid_generation_response",
                message=str(exc),
            )
        except ValueError as exc:
            last_error = AppError(
                status_code=502,
                code="invalid_generation_response",
                message="The model returned invalid JSON. Please try again.",
            )
            _ = exc
        except ValidationError as exc:
            last_error = AppError(
                status_code=502,
                code="invalid_generation_response",
                message="The model returned an unexpected draft structure.",
            )
            _ = exc

    raise last_error or AppError(
        status_code=502,
        code="generation_failed",
        message="Could not generate drafts. Please try again.",
    )


async def _post_once(
    *, settings: Settings, headers: dict[str, str], body: dict
) -> str:
    try:
        async with httpx.AsyncClient(
            timeout=settings.sarvam_chat_timeout_seconds
        ) as client:
            resp = await client.post(
                settings.sarvam_chat_url, headers=headers, json=body
            )
    except httpx.TimeoutException as exc:
        raise _RetryableClientError("Draft generation timed out.") from exc
    except httpx.HTTPError as exc:
        raise _RetryableClientError("Could not reach the draft generation service.") from exc

    payload: object
    try:
        payload = resp.json()
    except ValueError:
        payload = {}

    if resp.status_code >= 400:
        message = _extract_error_message(payload) or "Draft generation failed."
        if resp.status_code in (429, 500, 503):
            raise _RetryableClientError(message)
        if resp.status_code in (401, 403):
            raise AppError(
                status_code=502,
                code="upstream_auth_error",
                message="The transcription/generation provider rejected the API key.",
            )
        if resp.status_code == 402:
            raise AppError(
                status_code=502,
                code="upstream_credits_exhausted",
                message="The provider credit balance is exhausted.",
            )
        raise AppError(
            status_code=502,
            code="generation_failed",
            message=message,
        )

    choice = _first_choice(payload)
    if choice is None:
        raise _RetryableClientError("The model returned an unexpected response.")

    # A truncated response can occur if reasoning consumed max_tokens.
    if choice.get("finish_reason") == "length":
        raise _RetryableClientError(
            "The model ran out of tokens before producing valid JSON."
        )

    message = choice.get("message")
    content = message.get("content") if isinstance(message, dict) else None
    if not isinstance(content, str) or not content.strip():
        raise _RetryableClientError(
            "The model returned empty content (possible reasoning token exhaustion)."
        )

    return content


def _first_choice(payload: object) -> dict | None:
    if not isinstance(payload, dict):
        return None
    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices:
        return None
    first = choices[0]
    return first if isinstance(first, dict) else None


def _extract_error_message(payload: object) -> str | None:
    if not isinstance(payload, dict):
        return None
    err = payload.get("error")
    if isinstance(err, dict) and isinstance(err.get("message"), str):
        return err["message"].strip() or None
    if isinstance(err, str) and err.strip():
        return err.strip()
    if isinstance(payload.get("message"), str):
        return payload["message"].strip() or None
    return None
