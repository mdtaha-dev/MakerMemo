"""In-memory sliding-window rate limits for credit-consuming endpoints.

Both limits apply to /api/voice/transcribe and /api/content/generate combined:
- per client IP: RATE_LIMIT_PER_IP_PER_HOUR (default 10) per hour
- global: RATE_LIMIT_GLOBAL_PER_DAY (default 150) per day

Client IP resolution never trusts X-Forwarded-For from an untrusted direct peer.
When the TCP peer is a configured trusted proxy, prefer Cloudflare's
CF-Connecting-IP (which Cloudflare overwrites/rejects if forged), otherwise take
the rightmost X-Forwarded-For entry that is not itself a trusted proxy.
"""

from __future__ import annotations

import ipaddress
import math
import threading
import time
from collections import deque
from dataclasses import dataclass

from fastapi import Depends, Request

from app.config import Settings, get_settings
from app.errors import AppError

_HOUR = 3600.0
_DAY = 86400.0
_MAX_TRACKED_KEYS = 10_000

_IP_LIMIT_MESSAGE = "Too many requests from your IP. Please try again later."
_GLOBAL_LIMIT_MESSAGE = (
    "MakerMemo has reached its daily usage limit. Please try again tomorrow."
)
_GITHUB_IP_LIMIT_MESSAGE = "Too many GitHub lookups from your IP. Please try again later."
_TTS_IP_LIMIT_MESSAGE = "Too many spoken reply requests from your IP. Please try again later."


@dataclass(frozen=True)
class _Rule:
    key: tuple[str, str]
    limit: int
    window: float
    message: str


class _SlidingWindowLimiter:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hits: dict[tuple[str, str], deque[float]] = {}

    def check_and_record(
        self, rules: list[_Rule], now: float
    ) -> tuple[bool, str | None, float]:
        """Atomically check every rule; record hits only when all rules pass."""
        with self._lock:
            self._prune(now, rules)

            for rule in rules:
                hits = self._hits.get(rule.key)
                if not hits:
                    continue
                while hits and now - hits[0] >= rule.window:
                    hits.popleft()
                if not hits:
                    del self._hits[rule.key]
                    continue
                if len(hits) >= rule.limit:
                    retry_after = max(0.0, rule.window - (now - hits[0]))
                    return False, rule.message, retry_after

            for rule in rules:
                self._hits.setdefault(rule.key, deque()).append(now)
            return True, None, 0.0

    def _prune(self, now: float, rules: list[_Rule]) -> None:
        windows: dict[str, float] = {}
        for rule in rules:
            kind = rule.key[0]
            windows[kind] = max(windows.get(kind, 0.0), rule.window)
        for key in list(self._hits):
            hits = self._hits[key]
            rule_window = windows.get(key[0], _HOUR)
            while hits and now - hits[0] >= rule_window:
                hits.popleft()
            if not hits:
                del self._hits[key]

        # Bound memory if many distinct IPs hit the service.
        while len(self._hits) > _MAX_TRACKED_KEYS:
            oldest = next(iter(self._hits))
            del self._hits[oldest]

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


_limiter = _SlidingWindowLimiter()


def reset_rate_limits() -> None:
    """Clear in-memory limits (used by tests)."""
    _limiter.reset()


def _parse_ip(value: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    value = value.strip()
    if not value:
        return None
    if value.startswith("["):  # [2001:db8::1]:1234
        value = value[1:].split("]", 1)[0]
    elif value.count(":") == 1:  # 203.0.113.1:1234
        value = value.split(":", 1)[0]
    try:
        return ipaddress.ip_address(value.split("%", 1)[0])
    except ValueError:
        return None


def _is_trusted(
    value: str, networks: tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...]
) -> bool:
    ip = _parse_ip(value)
    return ip is not None and any(ip in network for network in networks)


def resolve_client_ip(request: Request, settings: Settings) -> str:
    peer = request.client.host if request.client else ""
    if not _is_trusted(peer, settings.trusted_proxy_cidrs):
        # Direct connection: ignore all forwarded headers, they can be forged.
        return peer or "unknown"

    # On Render, Cloudflare sets CF-Connecting-IP and rejects client-supplied
    # values; X-Forwarded-For can have a client-forged leftmost entry.
    cf_ip = request.headers.get("cf-connecting-ip", "")
    if settings.trust_cf_connecting_ip and "," not in cf_ip:
        parsed = _parse_ip(cf_ip)
        if parsed:
            return str(parsed)

    xff = request.headers.get("x-forwarded-for", "")
    for entry in reversed([p.strip() for p in xff.split(",") if p.strip()]):
        parsed = _parse_ip(entry)
        if parsed and not _is_trusted(entry, settings.trusted_proxy_cidrs):
            return str(parsed)
    return peer


def enforce_rate_limit(
    request: Request, settings: Settings = Depends(get_settings)
) -> None:
    client_ip = resolve_client_ip(request, settings)
    rules = [
        _Rule(
            key=("ip", client_ip),
            limit=settings.rate_limit_per_ip_per_hour,
            window=_HOUR,
            message=_IP_LIMIT_MESSAGE,
        ),
        _Rule(
            key=("global", "all"),
            limit=settings.rate_limit_global_per_day,
            window=_DAY,
            message=_GLOBAL_LIMIT_MESSAGE,
        ),
    ]
    allowed, message, retry_after = _limiter.check_and_record(rules, time.monotonic())
    if not allowed:
        raise AppError(
            status_code=429,
            code="rate_limited",
            message=message or _IP_LIMIT_MESSAGE,
            retry_after_seconds=max(1, math.ceil(retry_after)),
        )


def enforce_github_rate_limit(
    request: Request, settings: Settings = Depends(get_settings)
) -> None:
    """Per-IP limit for GitHub lookups only; never consumes Sarvam quota."""
    client_ip = resolve_client_ip(request, settings)
    rules = [
        _Rule(
            key=("github_ip", client_ip),
            limit=settings.github_rate_limit_per_ip_per_hour,
            window=_HOUR,
            message=_GITHUB_IP_LIMIT_MESSAGE,
        )
    ]
    allowed, message, retry_after = _limiter.check_and_record(rules, time.monotonic())
    if not allowed:
        raise AppError(
            status_code=429,
            code="rate_limited",
            message=message or _GITHUB_IP_LIMIT_MESSAGE,
            retry_after_seconds=max(1, math.ceil(retry_after)),
        )


def enforce_tts_rate_limit(
    request: Request, settings: Settings = Depends(get_settings)
) -> None:
    """Per-IP limit for Bulbul spoken replies; never consumes transcribe/draft quota."""
    client_ip = resolve_client_ip(request, settings)
    rules = [
        _Rule(
            key=("tts_ip", client_ip),
            limit=settings.tts_rate_limit_per_ip_per_hour,
            window=_HOUR,
            message=_TTS_IP_LIMIT_MESSAGE,
        )
    ]
    allowed, message, retry_after = _limiter.check_and_record(rules, time.monotonic())
    if not allowed:
        raise AppError(
            status_code=429,
            code="rate_limited",
            message=message or _TTS_IP_LIMIT_MESSAGE,
            retry_after_seconds=max(1, math.ceil(retry_after)),
        )
