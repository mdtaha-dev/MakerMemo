# MakerMemo

Your work, remembered. Your story, ready.

A voice-first app for developers and indie founders: record what you worked on,
add GitHub context and screenshots, and get LinkedIn and X drafts grounded in
your real work. English and Hinglish.

**Status:** Day 1 of the Sarvam Year-End Hackathon. Work in progress.

**Planned stack:** React, FastAPI, Supabase, Sarvam (Saaras, Sarvam 105B, Bulbul)

## Run locally

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit backend/.env and set SARVAM_API_KEY (never commit this file)
uvicorn app.main:app --reload --port 8000
```

Check health: `curl http://localhost:8000/health`

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` to
`http://localhost:8000`, so the browser never sees Sarvam credentials.

### Tests

```bash
cd backend
pytest -q
```

Validation tests mock Sarvam (no API key or network calls required).

## Current scope

- `GET /health`
- `POST /api/voice/transcribe` — accepts WebM/MP4/WAV up to 5 MB, forwards to
  Sarvam Saaras (`saaras:v4`), returns `{"transcript": "..."}`.
- `POST /api/content/generate` — accepts evidence items, platforms, language and
  tone; calls Sarvam 105B with `response_format: json_schema`, thinking disabled
  (`reasoning_effort: null`), bounded `max_tokens`, timeout, and at most one retry.
  Code-level checks strip leftover ID citations from sentence text, drop unknown
  evidence IDs, mark unsupported sentences (no valid ID, invented numbers, or
  verbatim evidence copies), flag X drafts over 280 characters, and build
  `content` and `facts_used` from supported sentences only. When nothing is
  supported, the API returns a clear message instead of empty drafts.
- Plain frontend recording page with 25-second auto-stop, editable transcript,
  microphone permission handling, "Create drafts", editable LinkedIn/X drafts,
  unsupported sentence markers, missing information, and copy buttons.

Auth and database are not implemented yet. No auto-publishing.

## Deploy to Render (single service)

`Dockerfile` builds `frontend/` with Node, installs `backend/requirements.txt` with
Python, and serves the built SPA and `/api/*` from one origin on `$PORT` (Render
sets `PORT`, default `10000`). API 404s always return `{"code", "message"}` JSON.

1. Create a **Web Service** from this repo with **Docker** as the runtime (Dockerfile at repo root).
2. Set the environment variables below in Render's dashboard. Do **not** commit secrets.
3. Health check path: `/health`. In production (`APP_ENV=production`, set in the
   Dockerfile), `/docs` and `/openapi.json` are disabled.

Required:

| Variable | Value |
| --- | --- |
| `SARVAM_API_KEY` | Your Sarvam API subscription key (secret) |

Rate limits and proxy trust (optional; defaults shown):

| Variable | Default | Purpose |
| --- | --- | --- |
| `RATE_LIMIT_PER_IP_PER_HOUR` | `10` | Max transcribe + generate calls per client IP per hour |
| `RATE_LIMIT_GLOBAL_PER_DAY` | `150` | Max transcribe + generate calls across all users per day |
| `TRUSTED_PROXY_CIDRS` | private LAN ranges in production | Proxy IPs/CIDRs allowed to supply client-IP headers |
| `TRUST_CF_CONNECTING_IP` | `true` | Trust Cloudflare's `CF-Connecting-IP` from a trusted proxy |

Optional Sarvam tuning: `SARVAM_STT_MODE`, `SARVAM_STT_URL`, `SARVAM_TIMEOUT_SECONDS`,
`MAX_UPLOAD_BYTES`, `SARVAM_CHAT_URL`, `SARVAM_CHAT_MAX_TOKENS`,
`SARVAM_CHAT_TIMEOUT_SECONDS` (see `backend/.env.example`).

Rate-limit notes:
- Limits are in-memory and sliding-window, shared by `/api/voice/transcribe` and
  `/api/content/generate`. Render's `$PORT` service runs one Uvicorn worker so the
  global daily cap is accurate per instance; if you scale to multiple instances,
  move the counters to a shared store (e.g. Redis).
- Direct connections never trust `X-Forwarded-For`. On Render, peer IPs are
  private (`10.x`), and Cloudflare sets `CF-Connecting-IP` while rejecting
  client-supplied values. Over-limit requests return `429 {"code": "rate_limited",
  "message": "..."}` with `Retry-After`, and the UI shows that message.

