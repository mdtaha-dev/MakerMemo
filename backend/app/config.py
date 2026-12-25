import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

# Secrets are read only from backend/.env, never from the repo root or browser.
load_dotenv(Path(__file__).resolve().parents[1] / ".env")


@dataclass(frozen=True)
class Settings:
    sarvam_api_key: str
    sarvam_stt_mode: str
    sarvam_stt_url: str
    sarvam_timeout_seconds: float
    max_upload_bytes: int


def get_settings() -> Settings:
    return Settings(
        sarvam_api_key=os.getenv("SARVAM_API_KEY", "").strip(),
        sarvam_stt_mode=os.getenv("SARVAM_STT_MODE", "translit").strip() or "translit",
        sarvam_stt_url=os.getenv(
            "SARVAM_STT_URL", "https://api.sarvam.ai/speech-to-text"
        ).strip(),
        sarvam_timeout_seconds=float(os.getenv("SARVAM_TIMEOUT_SECONDS", "30")),
        max_upload_bytes=int(os.getenv("MAX_UPLOAD_BYTES", str(5 * 1024 * 1024))),
    )
