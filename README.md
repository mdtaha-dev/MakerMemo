# MakerMemo

Your work, remembered. Your story, ready.

Live: https://makermemo.onrender.com
Free hosting can take about a minute to wake up.

![MakerMemo draft editor](docs/editor.png)

## The problem

Developers do real work but forget the details when it is time to post. MakerMemo turns a short voice update into drafts you can check before sharing.

## How it works

1. Record a voice update (up to 25 seconds) or type it.
2. Correct the transcript.
3. Create LinkedIn and X drafts.
4. Check each sentence against its receipt, then copy and post yourself.

MakerMemo does not auto-publish.

## Sarvam products used

- **Saaras v4** (`saaras:v4`) for speech to text (`POST /api/voice/transcribe`).
- **Sarvam 105B** (`sarvam-105b`) for draft generation (`POST /api/content/generate`), with structured JSON output and thinking disabled.

## How grounding works

The backend asks the model to use only the evidence you provide and to attach evidence IDs to each sentence. Before returning a draft, the code:

- removes leftover evidence-ID references and attribution phrases from sentence text;
- drops unknown evidence IDs;
- marks a sentence unsupported if it has no valid evidence ID, contains a number not found in its cited evidence, or copies the transcript/evidence too closely;
- builds the draft text and `facts_used` only from supported sentences; and
- flags X drafts over 280 characters.

These checks do not prove a sentence is true. They only show whether a sentence is tied to the evidence you gave. Review every draft before posting.

## Privacy

- **Sent to Sarvam:** your recorded audio file for transcription, and your transcript plus the language, tone, and platform choices for draft generation.
- **Stored by this app:** no account, database, or saved history. The transcript, drafts, and audio preview stay in your browser memory until you refresh or close the page. The backend keeps rate-limit counters in memory (IP and request timestamps) to protect credits. API keys stay in `backend/.env` on the server and are never sent to the browser.

## Progress

- **Day 1:** voice recording and transcription.
- **Day 2:** evidence-backed LinkedIn/X drafts, new check-in and draft editor UI, and single-service Render deployment.

## Next (not built yet)

- GitHub context
- Screenshots
- Login and saved history
- Voice editing
- Bulbul confirmations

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

Tests mock Sarvam (no API key or network calls required).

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
