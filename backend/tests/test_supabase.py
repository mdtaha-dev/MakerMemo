import httpx
from fastapi.testclient import TestClient

from app.main import app


class FakeResponse:
    def __init__(self, status_code=200, payload=None, text=""):
        self.status_code = status_code
        self._payload = payload
        self.text = text
        self.content = b"x" if payload is not None else b""

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


class FakeAsyncClient:
    calls: list[dict] = []
    responses: list = []

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def get(self, url, headers=None, params=None):
        self.calls.append({"method": "GET", "url": url, "headers": headers, "params": params})
        return self._pop()

    async def post(self, url, headers=None, params=None, json=None):
        self.calls.append({"method": "POST", "url": url, "headers": headers, "params": params, "json": json})
        return self._pop()

    async def patch(self, url, headers=None, params=None, json=None):
        self.calls.append({"method": "PATCH", "url": url, "headers": headers, "params": params, "json": json})
        return self._pop()

    async def delete(self, url, headers=None, params=None, json=None):
        self.calls.append({"method": "DELETE", "url": url, "headers": headers, "params": params, "json": json})
        return self._pop()

    async def request(self, method, url, headers=None, params=None, json=None):
        self.calls.append({"method": method, "url": url, "headers": headers, "params": params, "json": json})
        return self._pop()

    def _pop(self):
        if self.responses:
            r = self.responses.pop(0)
            if isinstance(r, Exception):
                raise r
            return r
        return FakeResponse(200, {})


def setup(monkeypatch, responses):
    FakeAsyncClient.calls = []
    FakeAsyncClient.responses = list(responses)
    monkeypatch.setattr("app.clients.supabase.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "pub-key")


def test_config_reports_disabled_without_env(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY", raising=False)
    resp = TestClient(app).get("/api/config")
    assert resp.status_code == 200
    body = resp.json()
    assert body["supabase_enabled"] is False
    assert body["supabase_url"] is None


def test_config_reports_enabled(monkeypatch):
    setup(monkeypatch, [])
    resp = TestClient(app).get("/api/config")
    assert resp.status_code == 200
    body = resp.json()
    assert body["supabase_enabled"] is True
    assert body["supabase_url"] == "https://example.supabase.co"
    assert body["supabase_publishable_key"] == "pub-key"


def test_me_requires_token(monkeypatch):
    setup(monkeypatch, [])
    resp = TestClient(app).get("/api/me")
    assert resp.status_code == 401
    assert resp.json()["code"] == "missing_token"


def test_me_rejects_invalid_token(monkeypatch):
    setup(monkeypatch, [FakeResponse(401, {"message": "bad jwt"})])
    resp = TestClient(app).get("/api/me", headers={"Authorization": "Bearer bad"})
    assert resp.status_code == 401
    assert resp.json()["code"] == "invalid_token"


def test_me_creates_profile_on_first_sign_in(monkeypatch):
    setup(
        monkeypatch,
        [
            FakeResponse(200, {"id": "user-1", "email": "taha@example.com"}),  # auth/v1/user
            FakeResponse(200, []),  # profile select
            FakeResponse(201, [{"id": "user-1", "display_name": None, "role": None, "language": "english", "tone": "natural"}]),  # profile insert
        ],
    )
    resp = TestClient(app).get("/api/me", headers={"Authorization": "Bearer good"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == "user-1"
    assert body["email"] == "taha@example.com"
    assert body["language"] == "english"
    # verify auth header forwarded
    assert FakeAsyncClient.calls[0]["headers"]["Authorization"] == "Bearer good"
    assert FakeAsyncClient.calls[0]["headers"]["apikey"] == "pub-key"
    # profile insert uses real schema column names
    insert = FakeAsyncClient.calls[2]["json"]
    assert insert["id"] == "user-1"
    assert "user_id" not in insert
    assert insert["language"] == "english"


def test_projects_list_uses_user_token(monkeypatch):
    setup(
        monkeypatch,
        [
            FakeResponse(200, {"id": "user-1", "email": "taha@example.com"}),
            FakeResponse(200, [{"id": "p1", "name": "MakerMemo", "description": None, "github_repo": None, "created_at": None, "updated_at": None}]),
        ],
    )
    resp = TestClient(app).get("/api/projects", headers={"Authorization": "Bearer good"})
    assert resp.status_code == 200
    body = resp.json()
    assert body[0]["name"] == "MakerMemo"
    assert "/rest/v1/projects" in FakeAsyncClient.calls[1]["url"]
    assert FakeAsyncClient.calls[1]["headers"]["Authorization"] == "Bearer good"


def test_create_project(monkeypatch):
    setup(
        monkeypatch,
        [
            FakeResponse(200, {"id": "user-1", "email": "taha@example.com"}),
            FakeResponse(201, [{"id": "p1", "name": "MakerMemo", "description": "desc", "github_repo": None, "created_at": "now", "updated_at": "now"}]),
        ],
    )
    resp = TestClient(app).post(
        "/api/projects",
        headers={"Authorization": "Bearer good"},
        json={"name": "MakerMemo", "description": "desc"},
    )
    assert resp.status_code == 201
    assert resp.json()["id"] == "p1"
    sent = FakeAsyncClient.calls[1]["json"]
    assert sent["user_id"] == "user-1"
    assert sent["name"] == "MakerMemo"


def test_create_check_in_saves_evidence_and_drafts(monkeypatch):
    setup(
        monkeypatch,
        [
            FakeResponse(200, {"id": "user-1", "email": "taha@example.com"}),  # auth
            FakeResponse(201, [{"id": "c1", "project_id": "p1", "transcript": "hi", "created_at": "now", "updated_at": "now"}]),
            FakeResponse(201, [{"id": "e1", "check_in_id": "c1", "ref": "ev_1", "type": "transcript", "text": "hi", "source_url": None, "storage_path": None, "meta": {}, "created_at": "now", "updated_at": "now"}]),
            FakeResponse(201, [{"id": "d1", "check_in_id": "c1", "platform": "linkedin", "content": "hi", "sentences": [], "facts_used": [], "missing_information": [], "status": "draft", "created_at": "now", "updated_at": "now"}]),
        ],
    )
    payload = {
        "project_id": "p1",
        "transcript": "hi",
        "evidence": [{"ref": "ev_1", "type": "transcript", "text": "hi", "source_url": None, "storage_path": None, "meta": {}}],
        "drafts": [{"platform": "linkedin", "content": "hi", "sentences": [], "facts_used": [], "missing_information": [], "warnings": [], "over_limit": False}],
    }
    resp = TestClient(app).post("/api/check-ins", headers={"Authorization": "Bearer good"}, json=payload)
    assert resp.status_code == 201
    body = resp.json()
    assert body["id"] == "c1"
    assert body["project_id"] == "p1"
    assert body["evidence"][0]["ref"] == "ev_1"
    assert body["drafts"][0]["platform"] == "linkedin"
    # real table names
    assert "/rest/v1/check_ins" in FakeAsyncClient.calls[1]["url"]
    assert "/rest/v1/evidence" in FakeAsyncClient.calls[2]["url"]
    assert "/rest/v1/content_drafts" in FakeAsyncClient.calls[3]["url"]
    # real column names
    assert FakeAsyncClient.calls[1]["json"] == {"user_id": "user-1", "project_id": "p1", "transcript": "hi"}
    assert FakeAsyncClient.calls[2]["json"][0]["ref"] == "ev_1"
    assert "evidence_id" not in FakeAsyncClient.calls[2]["json"][0]


def test_create_check_in_requires_project(monkeypatch):
    setup(monkeypatch, [FakeResponse(200, {"id": "user-1", "email": "taha@example.com"})])
    payload = {
        "project_id": "",
        "transcript": "hi",
        "evidence": [{"ref": "ev_1", "type": "transcript", "text": "hi", "meta": {}}],
        "drafts": [],
    }
    resp = TestClient(app).post("/api/check-ins", headers={"Authorization": "Bearer good"}, json=payload)
    assert resp.status_code == 400


def test_update_draft(monkeypatch):
    setup(
        monkeypatch,
        [
            FakeResponse(200, {"id": "user-1", "email": "taha@example.com"}),
            FakeResponse(200, [{"id": "d1", "check_in_id": "c1", "platform": "linkedin", "content": "edited", "sentences": [], "facts_used": [], "missing_information": [], "status": "draft", "created_at": "now", "updated_at": "now2"}]),
        ],
    )
    resp = TestClient(app).patch(
        "/api/drafts/d1",
        headers={"Authorization": "Bearer good"},
        json={"content": "edited", "sentences": [], "facts_used": [], "missing_information": [], "warnings": [], "over_limit": False},
    )
    assert resp.status_code == 200
    assert resp.json()["content"] == "edited"
    assert "/rest/v1/content_drafts" in FakeAsyncClient.calls[1]["url"]
