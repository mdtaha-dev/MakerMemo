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
