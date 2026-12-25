import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

# Secrets are read only from backend/.env, never from the repo root or browser.
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

MAX_EVIDENCE_ITEMS = 5
MAX_EVIDENCE_TEXT_CHARS = 2000
MAX_EVIDENCE_ID_CHARS = 64
MAX_PLATFORMS = 2
MAX_SENTENCES_PER_DRAFT = 12
MAX_MISSING_INFO_ITEMS = 5
X_MAX_CHARS = 280


@dataclass(frozen=True)
class Settings:
    sarvam_api_key: str
    sarvam_stt_mode: str
    sarvam_stt_url: str
    sarvam_timeout_seconds: float
    max_upload_bytes: int
    sarvam_chat_url: str
    sarvam_chat_max_tokens: int
    sarvam_chat_timeout_seconds: float
    sarvam_chat_max_attempts: int = 2  # initial call + at most one retry


def get_settings() -> Settings:
    return Settings(
        sarvam_api_key=os.getenv("SARVAM_API_KEY", "").strip(),
        sarvam_stt_mode=os.getenv("SARVAM_STT_MODE", "translit").strip() or "translit",
        sarvam_stt_url=os.getenv(
            "SARVAM_STT_URL", "https://api.sarvam.ai/speech-to-text"
        ).strip(),
        sarvam_timeout_seconds=float(os.getenv("SARVAM_TIMEOUT_SECONDS", "30")),
        max_upload_bytes=int(os.getenv("MAX_UPLOAD_BYTES", str(5 * 1024 * 1024))),
        sarvam_chat_url=os.getenv(
            "SARVAM_CHAT_URL", "https://api.sarvam.ai/v1/chat/completions"
        ).strip(),
        sarvam_chat_max_tokens=int(os.getenv("SARVAM_CHAT_MAX_TOKENS", "1200")),
        sarvam_chat_timeout_seconds=float(
            os.getenv("SARVAM_CHAT_TIMEOUT_SECONDS", "40")
        ),
    )
