import ipaddress
import json
import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

# Secrets are read only from backend/.env, never from the repo root or browser.
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

MAX_EVIDENCE_ITEMS = 12
MAX_EVIDENCE_TEXT_CHARS = 2000
MAX_EVIDENCE_ID_CHARS = 64
MAX_PLATFORMS = 2
MAX_SENTENCES_PER_DRAFT = 12
MAX_MISSING_INFO_ITEMS = 5
X_MAX_CHARS = 280

GITHUB_API_BASE = "https://api.github.com"
GITHUB_ACCEPT = "application/vnd.github+json"
GITHUB_API_VERSION = "2022-11-28"
GITHUB_TIMEOUT_SECONDS = 10.0
# README excerpt/commit text must fit inside a single evidence item,
# leaving room for the frontend's "README excerpt for ..." / "Commit ..." prefix.
GITHUB_README_MAX_CHARS = MAX_EVIDENCE_TEXT_CHARS
GITHUB_EVIDENCE_PREFIX_RESERVE = 120

# Saaras v4 keyterm prompting limits (see docs.sarvam.ai keyterm prompting).
MAX_SARVAM_KEYTERMS = 50
MAX_SARVAM_KEYTERM_CHARS = 64
DEFAULT_SARVAM_KEYTERMS = (
    "MakerMemo",
    "Render",
    "Sarvam",
    "Saaras",
    "Bulbul",
    "FastAPI",
    "Supabase",
    "GitHub",
    "commit",
    "repo",
    "deploy",
)
GITHUB_COMMIT_COUNT = 15
GITHUB_MAX_SELECTIONS = 5

# Render's web services see a private proxy IP as the TCP peer. If no explicit
# TRUSTED_PROXY_CIDRS is configured in production, trust private networks only.
_DEFAULT_TRUSTED_PROXIES = (
    "127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,::1/128,fc00::/7"
)


def is_production() -> bool:
    return (
        os.getenv("APP_ENV", "").strip().lower() in {"production", "prod"}
        or bool(os.getenv("RENDER", "").strip())
    )


def parse_trusted_proxies(raw: str) -> tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...]:
    networks: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
    for item in raw.split(","):
        item = item.strip()
        if not item:
            continue
        try:
            networks.append(ipaddress.ip_network(item, strict=False))
        except ValueError:
            # Ignore malformed entries rather than failing startup.
            continue
    return tuple(networks)


def trusted_proxy_networks() -> tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...]:
    raw = os.getenv("TRUSTED_PROXY_CIDRS", "").strip()
    if not raw and is_production():
        raw = _DEFAULT_TRUSTED_PROXIES
    return parse_trusted_proxies(raw)


def parse_sarvam_keyterms(raw: str | None = None) -> list[str]:
    """Parse SARVAM_KEYTERMS (JSON array or comma-separated) within Saaras v4 limits."""
    value = (raw if raw is not None else os.getenv("SARVAM_KEYTERMS", "")).strip()
    if not value:
        candidates = list(DEFAULT_SARVAM_KEYTERMS)
    elif value.startswith("["):
        try:
            parsed = json.loads(value)
        except ValueError:
            candidates = list(DEFAULT_SARVAM_KEYTERMS)
        else:
            if not isinstance(parsed, list):
                candidates = list(DEFAULT_SARVAM_KEYTERMS)
            else:
                candidates = [str(item) for item in parsed]
    else:
        candidates = [part.strip() for part in value.split(",")]

    keyterms: list[str] = []
    seen: set[str] = set()
    for term in candidates:
        cleaned = " ".join(term.split())[:MAX_SARVAM_KEYTERM_CHARS]
        if not cleaned or cleaned.casefold() in seen:
            continue
        seen.add(cleaned.casefold())
        keyterms.append(cleaned)
        if len(keyterms) >= MAX_SARVAM_KEYTERMS:
            break
    return keyterms


@dataclass(frozen=True)
class Settings:
    sarvam_api_key: str
    sarvam_stt_mode: str
    sarvam_stt_url: str
    sarvam_keyterms: list[str]
    sarvam_timeout_seconds: float
    max_upload_bytes: int
    sarvam_chat_url: str
    sarvam_chat_max_tokens: int
    sarvam_chat_timeout_seconds: float
    rate_limit_per_ip_per_hour: int
    rate_limit_global_per_day: int
    trusted_proxy_cidrs: tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...]
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    github_token: str = ""
    github_rate_limit_per_ip_per_hour: int = 30
    sarvam_tts_url: str = "https://api.sarvam.ai/text-to-speech"
    sarvam_tts_model: str = "bulbul:v4-flash"
    sarvam_tts_speaker_en: str = "simran_en_customer"
    sarvam_tts_speaker_hinglish: str = "shubh_enhi_companion"
    sarvam_tts_speaker_tamil: str = "vijay_ta_narration"
    sarvam_tts_speaker_kannada: str = "chaitra_kn_conversation"
    sarvam_tts_speaker_malayalam: str = "sreejith_ml_customer"
    sarvam_tts_timeout_seconds: float = 20.0
    tts_rate_limit_per_ip_per_hour: int = 30
    trust_cf_connecting_ip: bool = True
    sarvam_chat_max_attempts: int = 2  # initial call + at most one retry


def get_settings() -> Settings:
    trust_cf_raw = os.getenv("TRUST_CF_CONNECTING_IP", "true").strip().lower()
    return Settings(
        sarvam_api_key=os.getenv("SARVAM_API_KEY", "").strip(),
        sarvam_stt_mode=os.getenv("SARVAM_STT_MODE", "translit").strip() or "translit",
        sarvam_stt_url=os.getenv(
            "SARVAM_STT_URL", "https://api.sarvam.ai/speech-to-text"
        ).strip(),
        sarvam_keyterms=parse_sarvam_keyterms(),
        sarvam_timeout_seconds=float(os.getenv("SARVAM_TIMEOUT_SECONDS", "30")),
        max_upload_bytes=int(os.getenv("MAX_UPLOAD_BYTES", str(5 * 1024 * 1024))),
        sarvam_chat_url=os.getenv(
            "SARVAM_CHAT_URL", "https://api.sarvam.ai/v1/chat/completions"
        ).strip(),
        sarvam_chat_max_tokens=int(os.getenv("SARVAM_CHAT_MAX_TOKENS", "1200")),
        sarvam_chat_timeout_seconds=float(
            os.getenv("SARVAM_CHAT_TIMEOUT_SECONDS", "40")
        ),
        rate_limit_per_ip_per_hour=int(
            os.getenv("RATE_LIMIT_PER_IP_PER_HOUR", "10")
        ),
        rate_limit_global_per_day=int(os.getenv("RATE_LIMIT_GLOBAL_PER_DAY", "150")),
        trusted_proxy_cidrs=trusted_proxy_networks(),
        supabase_url=os.getenv("SUPABASE_URL", "").strip().rstrip("/"),
        supabase_publishable_key=os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip(),
        github_token=os.getenv("GITHUB_TOKEN", "").strip(),
        github_rate_limit_per_ip_per_hour=int(
            os.getenv("GITHUB_RATE_LIMIT_PER_IP_PER_HOUR", "30")
        ),
        sarvam_tts_url=os.getenv(
            "SARVAM_TTS_URL", "https://api.sarvam.ai/text-to-speech"
        ).strip(),
        sarvam_tts_model=os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash").strip()
        or "bulbul:v4-flash",
        sarvam_tts_speaker_en=os.getenv(
            "SARVAM_TTS_SPEAKER_EN", "simran_en_customer"
        ).strip()
        or "simran_en_customer",
        sarvam_tts_speaker_hinglish=os.getenv(
            "SARVAM_TTS_SPEAKER_HINGLISH", "shubh_enhi_companion"
        ).strip()
        or "shubh_enhi_companion",
        sarvam_tts_speaker_tamil=os.getenv(
            "SARVAM_TTS_SPEAKER_TAMIL", "vijay_ta_narration"
        ).strip()
        or "vijay_ta_narration",
        sarvam_tts_speaker_kannada=os.getenv(
            "SARVAM_TTS_SPEAKER_KANNADA", "chaitra_kn_conversation"
        ).strip()
        or "chaitra_kn_conversation",
        sarvam_tts_speaker_malayalam=os.getenv(
            "SARVAM_TTS_SPEAKER_MALAYALAM", "sreejith_ml_customer"
        ).strip()
        or "sreejith_ml_customer",
        sarvam_tts_timeout_seconds=float(os.getenv("SARVAM_TTS_TIMEOUT_SECONDS", "20")),
        tts_rate_limit_per_ip_per_hour=int(
            os.getenv("TTS_RATE_LIMIT_PER_IP_PER_HOUR", "30")
        ),
        trust_cf_connecting_ip=trust_cf_raw not in {"0", "false", "no", "off"},
    )
