import io
import json

import httpx
from fastapi.testclient import TestClient

from app.main import app


class MockSarvamResponse:
    def __init__(self, status_code=200, payload=None, text=""):
        self.status_code = status_code
        self._payload = payload
        self.text = text

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


class MockAsyncClient:
    """Mock for httpx.AsyncClient used as an async context manager."""

    def __init__(self, *args, **kwargs):
        self.kwargs = kwargs
        self.last_request = None
        self.response = MockSarvamResponse(200, {"transcript": "hello world"})

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def post(self, url, headers=None, data=None, files=None):
        self.last_request = {
            "url": url,
            "headers": headers,
            "data": data,
            "files": files,
        }
        # Allow tests to inject a response/exception
        responder = getattr(self, "_responder", None)
        if responder:
            return responder(self.last_request)
        return self.response


def _client():
    return TestClient(app)


def test_health():
    client = _client()
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_transcribe_rejects_unsupported_type():
    client = _client()
    resp = client.post(
        "/api/voice/transcribe",
        files={"file": ("note.txt", b"hello", "text/plain")},
    )
    assert resp.status_code == 400
    assert resp.json()["code"] == "unsupported_media_type"


def test_transcribe_rejects_empty_file():
    client = _client()
    resp = client.post(
        "/api/voice/transcribe",
        files={"file": ("audio.webm", b"", "audio/webm")},
    )
    assert resp.status_code == 400
    assert resp.json()["code"] == "empty_file"


def test_transcribe_rejects_oversized_file(monkeypatch):
    # Set a tiny limit for the test
    monkeypatch.setenv("MAX_UPLOAD_BYTES", "10")
    # Clear cached settings by reloading config module-level usage pattern:
    # get_settings() reads env each time, so this is enough.
    client = _client()
    resp = client.post(
        "/api/voice/transcribe",
        files={"file": ("audio.wav", b"01234567890", "audio/wav")},
    )
    assert resp.status_code == 413
    assert resp.json()["code"] == "file_too_large"


def test_transcribe_strips_codec_and_forwards_to_sarvam(monkeypatch):
    captured = {}

    class CapturingClient(MockAsyncClient):
        async def post(self, url, headers=None, data=None, files=None):
            captured["url"] = url
            captured["headers"] = headers
            captured["data"] = data
            captured["files"] = files
            return MockSarvamResponse(200, {"transcript": "namaste world"})

    monkeypatch.setattr("app.clients.sarvam.httpx.AsyncClient", CapturingClient)
    monkeypatch.setenv("SARVAM_API_KEY", "secret-key")
    monkeypatch.setenv("SARVAM_STT_MODE", "translit")

    client = _client()
    resp = client.post(
        "/api/voice/transcribe",
        files={"file": ("clip.webm", b"fake-audio-bytes", "audio/webm;codecs=opus")},
    )

    assert resp.status_code == 200
    assert resp.json() == {"transcript": "namaste world"}

    # Verify forwarded request
    assert captured["url"] == "https://api.sarvam.ai/speech-to-text"
    assert captured["headers"] == {"api-subscription-key": "secret-key"}
    assert captured["data"]["model"] == "saaras:v4"
    assert captured["data"]["mode"] == "translit"
    assert isinstance(captured["data"]["keyterms"], str)
    assert json.loads(captured["data"]["keyterms"]) == [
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
    ]
    assert "keyterm" not in captured["data"]
    assert "hotwords" not in captured["data"]
    # file tuple: (filename, data, content_type) - content type must be stripped
    filename, data, content_type = captured["files"]["file"]
    assert filename == "clip.webm"
    assert data == b"fake-audio-bytes"
    assert content_type == "audio/webm"


def test_transcribe_handles_sarvam_timeout(monkeypatch):
    class TimeoutClient(MockAsyncClient):
        async def post(self, url, headers=None, data=None, files=None):
            raise httpx.TimeoutException("timed out")

    monkeypatch.setattr("app.clients.sarvam.httpx.AsyncClient", TimeoutClient)

    client = _client()
    resp = client.post(
        "/api/voice/transcribe",
        files={"file": ("audio.wav", b"fake-audio", "audio/wav")},
    )

    assert resp.status_code == 504
    body = resp.json()
    assert body["code"] == "upstream_timeout"
    assert "message" in body


def test_transcribe_handles_sarvam_error(monkeypatch):
    class ErrorClient(MockAsyncClient):
        async def post(self, url, headers=None, data=None, files=None):
            return MockSarvamResponse(401, {"message": "Invalid API key"})

    monkeypatch.setattr("app.clients.sarvam.httpx.AsyncClient", ErrorClient)

    client = _client()
    resp = client.post(
        "/api/voice/transcribe",
        files={"file": ("audio.wav", b"fake-audio", "audio/wav")},
    )

    assert resp.status_code == 400
    body = resp.json()
    assert body["code"] == "transcription_failed"
    assert body["message"] == "Invalid API key"


def test_transcribe_keyterms_configurable_via_env(monkeypatch):
    captured = {}

    class CapturingClient(MockAsyncClient):
        async def post(self, url, headers=None, data=None, files=None):
            captured["data"] = data
            return MockSarvamResponse(200, {"transcript": "ok"})

    monkeypatch.setattr("app.clients.sarvam.httpx.AsyncClient", CapturingClient)
    monkeypatch.setenv("SARVAM_API_KEY", "secret-key")
    monkeypatch.setenv("SARVAM_KEYTERMS", "MyRepo, FastAPI, MyRepo , Sarvam")

    resp = _client().post(
        "/api/voice/transcribe",
        files={"file": ("audio.wav", b"fake-audio", "audio/wav")},
    )
    assert resp.status_code == 200
    assert json.loads(captured["data"]["keyterms"]) == ["MyRepo", "FastAPI", "Sarvam"]


def test_sarvam_keyterms_respect_documented_limits(monkeypatch):
    from app.config import (
        MAX_SARVAM_KEYTERMS,
        MAX_SARVAM_KEYTERM_CHARS,
        parse_sarvam_keyterms,
    )

    assert MAX_SARVAM_KEYTERMS == 50
    assert MAX_SARVAM_KEYTERM_CHARS == 64

    terms = [f"term_{i}" for i in range(80)]
    terms.append("x" * 100)
    monkeypatch.setenv("SARVAM_KEYTERMS", json.dumps(terms))
    parsed = parse_sarvam_keyterms()
    assert len(parsed) == 50
    assert all(len(term) <= 64 for term in parsed)
    assert all(len(term.split()) == 1 for term in parsed)

    captured = {}

    class CapturingClient(MockAsyncClient):
        async def post(self, url, headers=None, data=None, files=None):
            captured["data"] = data
            return MockSarvamResponse(200, {"transcript": "ok"})

    monkeypatch.setattr("app.clients.sarvam.httpx.AsyncClient", CapturingClient)
    resp = _client().post(
        "/api/voice/transcribe",
        files={"file": ("audio.wav", b"fake-audio", "audio/wav")},
    )
    assert resp.status_code == 200
    sent = json.loads(captured["data"]["keyterms"])
    assert len(sent) == 50
    assert all(len(term) <= 64 for term in sent)
