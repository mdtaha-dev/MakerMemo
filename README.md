# MakerMemo

Your work, remembered. Your story, ready.

Live: https://makermemo.onrender.com

![MakerMemo draft with a highlighted sentence linked to its proof](docs/editor.png)
*Design concept*

## Try it in 60 seconds

1. Open the app and record a voice update (up to 30 seconds, English, Hinglish, Tamil, Kannada, or Malayalam) or type it.
2. Review and edit the transcript.
3. Optional: paste a public GitHub repo URL, load it, pick up to 5 commits, and choose whether to include the README.
4. Click **Create drafts** to generate LinkedIn and X drafts with hashtags.
5. Check each highlighted sentence against its proof receipt. Edit by voice or text if you like (with Undo). If details are missing, follow-up questions appear with a **Record follow-up** button back to the recorder.
6. Copy the draft (hashtags included) and post it yourself.

Drafts are written in first person ("I", or "we" only if the speaker used it for other people). Their detail follows the evidence: richer proof (transcript plus commits) gets fuller posts, while thin input stays short. Spoken replies are off by default. MakerMemo never posts for you.

## The problem

Developers do real work but forget the details when it is time to post. MakerMemo turns a short voice check-in into editable LinkedIn and X drafts you can verify against your own proof before sharing.

## What it does

- Turns a voice update (up to 30 seconds) or typed text into LinkedIn and X drafts in English, Hinglish, Tamil, Kannada, or Malayalam (Tamil, Kannada and Malayalam are written in native script, keeping product and technology names in English and digits 0-9).
- Attaches optional proof from a public GitHub repo (up to 5 commits and the README excerpt).
- Links every supported draft sentence back to its receipt.
- Matches post detail to the amount of evidence and adds grounded hashtags (shown separately, included on copy).
- Lists missing details as up to 3 follow-up questions with a **Record follow-up** button to record again and add new evidence.
- Edits a draft's wording by voice or text, with Undo.
- Speaks short preset confirmations in English, Hinglish, Tamil, Kannada, or Malayalam via an on/off switch on the drafts screen; off by default, remembered in your browser.
- Optionally saves projects, check-ins, drafts, and preferences to your account.

## Sarvam products used

| Product | Model | What it does in MakerMemo | Endpoint |
| --- | --- | --- | --- |
| Saaras v4 | `saaras:v4` | Transcribes check-ins and voice-edit instructions with keyterm prompting for developer and product names | `POST /api/voice/transcribe` |
| Sarvam 105B | `sarvam-105b` | Writes grounded LinkedIn and X drafts (structured JSON, thinking disabled) and applies wording-only edits | `POST /api/content/generate`, `POST /api/content/rewrite` |
| Bulbul v4 Flash | `bulbul:v4-flash` | Speaks short preset confirmations (`drafts_ready`, `drafts_ready_missing_info`, `edit_applied`, `edit_refused`) in English, Hinglish, Tamil, Kannada and Malayalam (native script for the last three), cached in memory per key and language | `POST /api/voice/speak` |

## How it works

```mermaid
flowchart LR
    A[Voice check-in] --> B[Saaras v4]
    B --> C[Editable transcript]
    G[Optional GitHub commits and README] --> D[Sarvam 105B]
    C --> D
    D --> E[Grounding checks]
    E --> F[LinkedIn and X drafts]
    F --> H[You copy and post]
    F -.-> I[Bulbul v4 Flash preset confirmation]
```

## How grounding works

The backend asks the model to use only the evidence you provide, treat GitHub commits as completed work (skipping merge commits in the prompt when other commits cover the work), and attach evidence IDs to each sentence. Only the transcript may support future or "next" plans. Before returning a draft, the code:

- removes leftover evidence-ID references and attribution phrases from sentence text;
- drops unknown evidence IDs;
- marks a sentence unsupported if it has no valid evidence ID, contains a number not found in its cited evidence, or uses third-person phrasing;
- marks future-plan phrasing unsupported unless the sentence cites transcript evidence (`unsupported_future_plan`), and commit hashes, "commit" wording, or `owner/repo` paths unsupported (`commit_metadata`);
- keeps hashtags in a separate `hashtags` field and filters them to tags from the project name, evidence words, or `#BuildInPublic` (no emojis), capped at 5 for LinkedIn and 2 for X;
- allows sentences that repeat evidence verbatim when they have a valid evidence ID and no unsupported number; if an English draft only repeats a Hinglish transcript, the generator retries once and then returns an error;
- treats GitHub README content as project context, not today's work;
- builds the draft text and `facts_used` only from supported sentences; and
- flags X drafts over 280 characters (hashtags included).

These checks do not prove a sentence is true. They only show whether a sentence is tied to the evidence you gave. Some code-level grounding checks work only for English wording (third-person phrasing, the English "commit" word, English future-plan phrasing, and English attribution phrases; English Hinglish-copy retry), and future-plan detection for Tamil/Kannada/Malayalam covers common script markers but not every phrasing, so drafts in non-English languages need extra review. GitHub commit messages and README text are treated as untrusted data, never instructions. Review every draft before posting.

## Privacy

- **Fetched from GitHub:** when you paste a public GitHub repo URL, the backend calls only `api.github.com` for repo name and description, a trimmed README excerpt (image links and badges removed), and the latest 15 commits (short hash, message, date, author, link). Nothing is fetched from your URL directly. Only the commits you tick and the optional README are used as proof.
- **Sent to Sarvam:** your recorded audio and key terms for transcription; your transcript, selected commit texts, optional README excerpt, project name (when set), and language, tone, and platform choices for draft generation; for edits, your instruction, the draft, and its proof; and, when spoken replies are turned on, preset server-owned confirmation messages (never free client text) for text-to-speech.
- **Stored by this app:** signed out, transcripts, drafts, and the audio preview stay in your browser memory until you refresh or close the page. Audio is not stored. If you sign in (optional), MakerMemo stores your profile, projects, check-in transcript, selected proof, and drafts in your Supabase project using your access token and row-level security. The backend keeps rate-limit counters and cached spoken-reply audio in memory. API keys stay on the server and are never sent to the browser.

## Tech stack

- **Frontend:** React, Vite, TypeScript, Tailwind CSS
- **Backend:** Python, FastAPI
- **Accounts and data:** Supabase (Auth, Postgres, row-level security)
- **Deployment:** Single-service Docker on Render

## Progress

- **Day 1:** voice recording and transcription with Saaras v4.
- **Day 2:** evidence-backed LinkedIn/X drafts, GitHub proof from a public repo URL, check-in and draft editor UI, and single-service Render deployment.
- **Day 3:** optional Supabase sign-in, saved projects/check-ins/drafts, history, preferences, and voice editing with Undo.
- **Day 4 (Dec 28):** glass UI polish, screen transitions, Web Audio UI sounds, Bulbul v4 Flash spoken confirmations (on `main`), and richer drafts with grounded hashtags and follow-up questions.
- **Day 5 (Dec 29):** spoken replies made opt-in (off by default), a fix for overlapping screens when switching tabs, and Tamil, Kannada and Malayalam added (UI, draft/rewrite prompts and native-script rules, Bulbul spoken replies, and schema validation).

Not built yet: screenshot uploads as proof, and languages beyond English, Hinglish, Tamil, Kannada and Malayalam.

## Run locally

Prerequisites: **Python 3.12** (matches the `Dockerfile`; older pinned `pydantic-core` wheels are not built for Python 3.14 on Windows without MSVC) and **Node.js**.

### Backend (Linux / macOS)

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit backend/.env and set SARVAM_API_KEY (never commit this file)
uvicorn app.main:app --reload --port 8000
```

### Backend (Windows PowerShell)

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Edit backend\.env and set SARVAM_API_KEY (never commit this file)
uvicorn app.main:app --reload --port 8000
```

Check health: `curl http://localhost:8000/health`

For sign-in and history, run `supabase/schema.sql` in your Supabase SQL Editor, then set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `backend/.env`. Never use the secret or service-role key.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` to `http://localhost:8000`, so the browser never sees Sarvam credentials.

### Tests and build

```bash
cd backend
pytest -q

cd ../frontend
npm test
npm run build
```

Backend tests mock Sarvam, GitHub, and Supabase. Frontend tests mock fetch, browser audio, and MediaRecorder (no API key or network calls required).

## Deploy to Render (single service)

`Dockerfile` builds `frontend/` with Node 22, installs `backend/requirements.txt` with Python 3.12, and serves the built SPA and `/api/*` from one origin on `$PORT` (default `10000`, single Uvicorn worker). API 404s always return `{"code", "message"}` JSON.

1. Create a **Web Service** from this repo with **Docker** as the runtime (`Dockerfile` at repo root).
2. Set the environment variables below in Render's dashboard. Do not commit secrets.
3. Health check path: `/health`. In production (`APP_ENV=production`, set in the `Dockerfile`), `/docs`, `/redoc`, and `/openapi.json` are disabled.

<details>
<summary>Environment variables</summary>

#### Required

| Variable | Value |
| --- | --- |
| `SARVAM_API_KEY` | Your Sarvam API subscription key (secret) |

#### Optional accounts

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Your Supabase publishable (anon) key; never use a service-role key |

#### Rate limits and proxy trust

The shared Sarvam limits apply to `/api/voice/transcribe`, `/api/content/generate`, and `/api/content/rewrite` combined. GitHub lookups and spoken replies each have their own separate per-IP limits.

| Variable | Default | Purpose |
| --- | --- | --- |
| `RATE_LIMIT_PER_IP_PER_HOUR` | `10` | Max transcribe + generate + rewrite calls per client IP per hour |
| `RATE_LIMIT_GLOBAL_PER_DAY` | `150` | Max transcribe + generate + rewrite calls across all users per day |
| `GITHUB_RATE_LIMIT_PER_IP_PER_HOUR` | `30` | Max GitHub context lookups per client IP per hour |
| `TTS_RATE_LIMIT_PER_IP_PER_HOUR` | `30` | Max Bulbul spoken-reply calls per client IP per hour |
| `TRUSTED_PROXY_CIDRS` | private LAN ranges in production | Proxy IPs/CIDRs allowed to supply client-IP headers |
| `TRUST_CF_CONNECTING_IP` | `true` | Trust Cloudflare's `CF-Connecting-IP` from a trusted proxy |

#### Optional GitHub and Sarvam tuning

| Variable | Default | Purpose |
| --- | --- | --- |
| `GITHUB_TOKEN` | unset | Raises GitHub's rate limit for public read-only requests |
| `SARVAM_STT_MODE` | `translit` | Saaras v4 transcription mode |
| `SARVAM_STT_URL` | `https://api.sarvam.ai/speech-to-text` | Saaras v4 REST endpoint |
| `SARVAM_TIMEOUT_SECONDS` | `30` | Timeout for STT requests |
| `SARVAM_KEYTERMS` | built-in dev terms | Comma-separated or JSON array (max 50 terms, 64 chars each) |
| `MAX_UPLOAD_BYTES` | `5242880` | Max audio upload size (5 MB) |
| `SARVAM_CHAT_URL` | `https://api.sarvam.ai/v1/chat/completions` | Sarvam 105B chat endpoint |
| `SARVAM_CHAT_MAX_TOKENS` | `1200` | Max output tokens per generation/rewrite |
| `SARVAM_CHAT_TIMEOUT_SECONDS` | `40` | Timeout for chat requests |
| `SARVAM_TTS_URL` | `https://api.sarvam.ai/text-to-speech` | Bulbul v4 Flash REST endpoint |
| `SARVAM_TTS_MODEL` | `bulbul:v4-flash` | TTS model identifier |
| `SARVAM_TTS_SPEAKER_EN` | `simran_en_customer` | English persona ID |
| `SARVAM_TTS_SPEAKER_HINGLISH` | `shubh_enhi_companion` | Hinglish persona ID |
| `SARVAM_TTS_TIMEOUT_SECONDS` | `20` | Timeout for TTS requests |

</details>
