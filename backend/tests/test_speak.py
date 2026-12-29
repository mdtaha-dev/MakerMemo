import httpx
from fastapi.testclient import TestClient

from app.main import app
from app.rate_limit import reset_rate_limits
from app.routes.voice import SPEAK_MESSAGES, reset_tts_cache


class _MockResponse:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


def _setup(monkeypatch):
    reset_rate_limits()
    reset_tts_cache()
    monkeypatch.setenv("SARVAM_API_KEY", "test-secret-key")


def test_speak_messages_are_short_and_complete():
    for key in ("drafts_ready", "drafts_ready_missing_info", "edit_applied", "edit_refused"):
        for lang in ("english", "hinglish", "tamil", "kannada", "malayalam"):
            msg = SPEAK_MESSAGES[(key, lang)]
            assert msg.strip()
            assert len(msg) < 120


def test_speak_rejects_extra_fields_and_unknown_keys(monkeypatch):
    _setup(monkeypatch)
    client = TestClient(app)

    resp = client.post(
        "/api/voice/speak",
        json={"key": "drafts_ready", "language": "english", "text": "free client text"},
    )
    assert resp.status_code == 400

    resp = client.post(
        "/api/voice/speak",
        json={"key": "not_a_real_key", "language": "english"},
    )
    assert resp.status_code == 400


def test_speak_forwards_to_bulbul_and_caches(monkeypatch):
    _setup(monkeypatch)
    calls = []

    class CapturingClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            calls.append({"url": url, "headers": headers, "json": json})
            return _MockResponse(200, {"audios": ["UklGRfakewav=="]})

    monkeypatch.setattr("app.clients.sarvam_tts.httpx.AsyncClient", CapturingClient)
    client = TestClient(app)

    first = client.post("/api/voice/speak", json={"key": "drafts_ready", "language": "hinglish"})
    second = client.post("/api/voice/speak", json={"key": "drafts_ready", "language": "hinglish"})

    assert first.status_code == 200
    assert second.status_code == 200
    assert first.json() == second.json()
    assert first.json()["message"] == SPEAK_MESSAGES[("drafts_ready", "hinglish")]
    assert first.json()["audio"] == "UklGRfakewav=="
    assert first.json()["content_type"] == "audio/wav"

    assert len(calls) == 1
    assert calls[0]["url"] == "https://api.sarvam.ai/text-to-speech"
    assert calls[0]["headers"]["api-subscription-key"] == "test-secret-key"
    assert calls[0]["json"]["model"] == "bulbul:v4-flash"
    assert calls[0]["json"]["language_code"] == "hi-IN"
    assert calls[0]["json"]["speaker"] == "shubh_enhi_companion"
    assert calls[0]["json"]["output_audio_codec"] == "wav"


def test_speak_uses_separate_rate_limit(monkeypatch):
    _setup(monkeypatch)
    monkeypatch.setenv("TTS_RATE_LIMIT_PER_IP_PER_HOUR", "1")
    monkeypatch.setenv("RATE_LIMIT_PER_IP_PER_HOUR", "5")

    class OkClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            return _MockResponse(200, {"audios": ["UklGRok=="]})

    monkeypatch.setattr("app.clients.sarvam_tts.httpx.AsyncClient", OkClient)
    client = TestClient(app)

    assert client.post("/api/voice/speak", json={"key": "drafts_ready", "language": "english"}).status_code == 200
    blocked = client.post("/api/voice/speak", json={"key": "edit_applied", "language": "english"})
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "rate_limited"


def test_speak_handles_upstream_timeout(monkeypatch):
    _setup(monkeypatch)

    class TimeoutClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            raise httpx.TimeoutException("timed out")

    monkeypatch.setattr("app.clients.sarvam_tts.httpx.AsyncClient", TimeoutClient)
    resp = TestClient(app).post("/api/voice/speak", json={"key": "edit_refused", "language": "english"})
    assert resp.status_code == 504
    assert resp.json()["code"] == "tts_timeout"
    assert "test-secret-key" not in resp.text
