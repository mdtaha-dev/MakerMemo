import asyncio

from fastapi import APIRouter, Depends, File, Request, UploadFile

from app.clients.sarvam import transcribe_audio
from app.clients.sarvam_tts import synthesize_speech
from app.config import get_settings
from app.errors import AppError
from app.rate_limit import enforce_rate_limit, enforce_tts_rate_limit
from app.schemas import Language, SpeakKey, SpeakRequest, SpeakResponse, TranscribeResponse

router = APIRouter()

# Server-owned confirmation strings (all under 120 characters).
# No arbitrary client text is ever sent to TTS.
SPEAK_MESSAGES: dict[tuple[SpeakKey, Language], str] = {
    ("drafts_ready", "english"): "Your drafts are ready. Check each sentence against its proof before posting.",
    ("drafts_ready", "hinglish"): "Aapke drafts ready hain. Post karne se pehle har sentence ko uske proof se check kar lo.",
    ("drafts_ready_missing_info", "english"): "Drafts are ready, though a few details are missing. Review them before posting.",
    ("drafts_ready_missing_info", "hinglish"): "Drafts ready hain, par kuch details missing hain. Post karne se pehle check kar lena.",
    ("edit_applied", "english"): "Edit applied. Check your updated draft before posting.",
    ("edit_applied", "hinglish"): "Edit apply ho gaya. Apna updated draft check kar lo.",
    ("edit_refused", "english"): "That edit was not applied because it is not backed by your proof.",
    ("edit_refused", "hinglish"): "Ye edit apply nahi hua kyunki iska proof available nahi hai.",
}

_tts_cache: dict[tuple[SpeakKey, Language], str] = {}
_tts_lock = asyncio.Lock()


def reset_tts_cache() -> None:
    """Clear in-memory TTS audio cache (used by tests)."""
    _tts_cache.clear()


ALLOWED_TYPES = {
    "audio/webm",
    "video/webm",  # some browsers label webm audio this way
    "audio/mp4",
    "video/mp4",
    "audio/wav",
    "audio/wave",
    "audio/x-wav",
}


def _normalize_content_type(content_type: str | None) -> str:
    if not content_type:
        return ""
    # Strip codec/parameters like "audio/webm;codecs=opus"
    return content_type.split(";", 1)[0].strip().lower()


@router.post(
    "/transcribe",
    response_model=TranscribeResponse,
    dependencies=[Depends(enforce_rate_limit)],
)
async def transcribe(request: Request, file: UploadFile = File(...)) -> TranscribeResponse:
    settings = get_settings()
    content_type = _normalize_content_type(file.content_type)

    if content_type not in ALLOWED_TYPES:
        raise AppError(
            status_code=400,
            code="unsupported_media_type",
            message=(
                "Unsupported audio type. Please upload a WebM, MP4, or WAV file."
            ),
        )

    data = await file.read()
    if not data:
        raise AppError(
            status_code=400,
            code="empty_file",
            message="The uploaded audio file is empty.",
        )

    if len(data) > settings.max_upload_bytes:
        raise AppError(
            status_code=413,
            code="file_too_large",
            message="Audio file is too large. Maximum size is 5 MB.",
        )

    filename = file.filename or "audio"
    transcript = await transcribe_audio(
        settings=settings,
        filename=filename,
        content_type=content_type,
        data=data,
    )

    return TranscribeResponse(transcript=transcript)


@router.post(
    "/speak",
    response_model=SpeakResponse,
    dependencies=[Depends(enforce_tts_rate_limit)],
)
async def speak(payload: SpeakRequest) -> SpeakResponse:
    cache_key = (payload.key, payload.language)
    message = SPEAK_MESSAGES[cache_key]

    cached = _tts_cache.get(cache_key)
    if cached is not None:
        return SpeakResponse(message=message, audio=cached, content_type="audio/wav")

    async with _tts_lock:
        cached = _tts_cache.get(cache_key)
        if cached is not None:
            return SpeakResponse(message=message, audio=cached, content_type="audio/wav")
        settings = get_settings()
        audio = await synthesize_speech(
            settings=settings,
            text=message,
            language=payload.language,
        )
        _tts_cache[cache_key] = audio

    return SpeakResponse(message=message, audio=audio, content_type="audio/wav")
