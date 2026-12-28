from fastapi.testclient import TestClient

from app.main import app, create_app


def _client(ip: str = "203.0.113.10") -> TestClient:
    async def asgi_with_peer(scope, receive, send):
        if scope["type"] == "http":
            scope = {**scope, "client": (ip, 12345)}
        await app(scope, receive, send)

    return TestClient(asgi_with_peer)


def _hit_transcribe(client: TestClient, **kwargs) -> int:
    # Rejected after the rate-limit dependency runs, so it still consumes a credit.
    return client.post(
        "/api/voice/transcribe",
        files={"file": ("note.txt", b"hello", "text/plain")},
        **kwargs,
    ).status_code


def _hit_generate(client: TestClient, **kwargs) -> int:
    return client.post("/api/content/generate", json={}, **kwargs).status_code


def test_api_404_and_405_stay_json():
    client = _client()
    resp = client.get("/api/does-not-exist")
    assert resp.status_code == 404
    assert resp.json()["code"] == "not_found"
    assert "message" in resp.json()

    resp = client.put("/api/voice/transcribe")
    assert resp.status_code == 405
    assert "code" in resp.json() and "message" in resp.json()

    resp = client.get("/no-such-page")
    assert resp.status_code == 404
    assert resp.json()["code"] == "not_found"


def test_docs_disabled_in_production(monkeypatch, tmp_path):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.setenv("STATIC_DIR", str(tmp_path))
    prod_app = create_app()
    client = TestClient(prod_app)
    for path in ("/docs", "/redoc", "/openapi.json"):
        resp = client.get(path)
        assert resp.status_code == 404
        assert resp.headers["content-type"].startswith("application/json")
        assert resp.json()["code"] == "not_found"

    monkeypatch.setenv("APP_ENV", "development")
    dev_client = TestClient(create_app())
    assert dev_client.get("/docs").status_code == 200
    assert dev_client.get("/openapi.json").status_code == 200


def test_serves_built_frontend_with_json_api_404s(monkeypatch, tmp_path):
    (tmp_path / "index.html").write_text("<html><body>MakerMemo</body></html>")
    assets = tmp_path / "assets"
    assets.mkdir()
    (assets / "app.js").write_text("console.log('ok')")
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("STATIC_DIR", str(tmp_path))
    client = TestClient(create_app())

    assert "MakerMemo" in client.get("/").text
    assert "MakerMemo" in client.get("/some/spa/route").text
    asset = client.get("/assets/app.js")
    assert asset.status_code == 200
    assert "immutable" in asset.headers.get("cache-control", "")

    for path in ("/api/missing", "/api/voice/missing", "/docs", "/openapi.json"):
        resp = client.get(path)
        assert resp.status_code == 404
        assert resp.headers["content-type"].startswith("application/json")
        assert "code" in resp.json() and "message" in resp.json()


def test_serves_og_image_not_spa(monkeypatch, tmp_path):
    (tmp_path / "index.html").write_text("<html><body>MakerMemo SPA</body></html>")
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"fake-og-image"
    (tmp_path / "og.png").write_bytes(png_bytes)
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("STATIC_DIR", str(tmp_path))
    client = TestClient(create_app())

    resp = client.get("/og.png")
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("image/png")
    assert resp.content == png_bytes
    assert b"MakerMemo SPA" not in resp.content


def test_per_ip_limit_shared_across_endpoints(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_IP_PER_HOUR", "3")
    monkeypatch.setenv("RATE_LIMIT_GLOBAL_PER_DAY", "100")
    monkeypatch.delenv("TRUSTED_PROXY_CIDRS", raising=False)

    client = _client("203.0.113.10")
    assert _hit_generate(client) == 400
    assert _hit_transcribe(client) == 400
    assert _hit_generate(client) == 400
    resp = client.post("/api/content/generate", json={})
    assert resp.status_code == 429
    body = resp.json()
    assert body["code"] == "rate_limited"
    assert "Too many requests from your IP" in body["message"]
    assert int(resp.headers["Retry-After"]) >= 1

    # A different client IP still has its own quota.
    assert _hit_generate(_client("203.0.113.11")) == 400


def test_global_limit_shared_across_ips(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_IP_PER_HOUR", "100")
    monkeypatch.setenv("RATE_LIMIT_GLOBAL_PER_DAY", "4")
    monkeypatch.delenv("TRUSTED_PROXY_CIDRS", raising=False)

    for n in range(4):
        assert _hit_generate(_client(f"203.0.113.{10 + n}")) == 400
    resp = _client("203.0.113.99").post("/api/content/generate", json={})
    assert resp.status_code == 429
    assert resp.json()["code"] == "rate_limited"
    assert "daily usage limit" in resp.json()["message"]


def test_spoofed_forwarded_headers_ignored_from_public_peer(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_IP_PER_HOUR", "2")
    monkeypatch.setenv("RATE_LIMIT_GLOBAL_PER_DAY", "100")
    monkeypatch.delenv("TRUSTED_PROXY_CIDRS", raising=False)
    headers = {
        "X-Forwarded-For": "198.51.100.1, 203.0.113.200",
        "CF-Connecting-IP": "198.51.100.2",
    }

    client = _client("203.0.113.50")
    assert _hit_generate(client, headers=headers) == 400
    assert _hit_generate(client, headers=headers) == 400
    assert client.post("/api/content/generate", json={}, headers=headers).status_code == 429

    # Same forged headers from another real peer must not be blocked.
    assert _hit_generate(_client("203.0.113.51"), headers=headers) == 400


def test_trusted_proxy_uses_cf_connecting_ip(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("TRUSTED_PROXY_CIDRS", "10.0.0.0/8")
    monkeypatch.setenv("TRUST_CF_CONNECTING_IP", "true")
    monkeypatch.setenv("RATE_LIMIT_PER_IP_PER_HOUR", "2")
    monkeypatch.setenv("RATE_LIMIT_GLOBAL_PER_DAY", "100")

    client = _client("10.1.2.3")
    headers = {
        "CF-Connecting-IP": "203.0.113.77",
        "X-Forwarded-For": "198.51.100.99",  # client-forged leftmost entry
    }
    assert _hit_generate(client, headers=headers) == 400
    assert _hit_generate(client, headers=headers) == 400
    assert client.post("/api/content/generate", json={}, headers=headers).status_code == 429

    # Different real client behind the same proxy is allowed.
    other = {**headers, "CF-Connecting-IP": "203.0.113.78"}
    assert _hit_generate(client, headers=other) == 400


def test_trusted_proxy_xff_fallback_when_cf_header_disabled(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("TRUSTED_PROXY_CIDRS", "10.0.0.0/8")
    monkeypatch.setenv("TRUST_CF_CONNECTING_IP", "false")
    monkeypatch.setenv("RATE_LIMIT_PER_IP_PER_HOUR", "1")
    monkeypatch.setenv("RATE_LIMIT_GLOBAL_PER_DAY", "100")

    client = _client("10.1.2.3")
    headers = {"X-Forwarded-For": "198.51.100.99, 203.0.113.78, 10.5.5.5"}
    assert _hit_generate(client, headers=headers) == 400
    assert client.post("/api/content/generate", json={}, headers=headers).status_code == 429
    other = {"X-Forwarded-For": "198.51.100.99, 203.0.113.79, 10.5.5.5"}
    assert _hit_generate(client, headers=other) == 400


def test_windows_expire(monkeypatch):
    import app.rate_limit as rate_limit

    now = 1_000_000.0
    monkeypatch.setattr(rate_limit.time, "monotonic", lambda: now)
    monkeypatch.setenv("RATE_LIMIT_PER_IP_PER_HOUR", "1")
    monkeypatch.setenv("RATE_LIMIT_GLOBAL_PER_DAY", "2")
    monkeypatch.delenv("TRUSTED_PROXY_CIDRS", raising=False)

    client = _client("203.0.113.10")
    assert _hit_generate(client) == 400
    assert client.post("/api/content/generate", json={}).status_code == 429

    now += 3601
    assert _hit_generate(client) == 400  # IP hour expired, global day still active
    assert client.post("/api/content/generate", json={}).status_code == 429

    now += 86401
    assert _hit_generate(_client("203.0.113.11")) == 400
