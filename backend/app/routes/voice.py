from fastapi import APIRouter, Depends, File, Request, UploadFile

from app.clients.sarvam import transcribe_audio
from app.config import get_settings
from app.errors import AppError
from app.rate_limit import enforce_rate_limit
from app.schemas import TranscribeResponse

router = APIRouter(dependencies=[Depends(enforce_rate_limit)])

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


@router.post("/transcribe", response_model=TranscribeResponse)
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
