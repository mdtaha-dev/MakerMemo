# MakerMemo - Agent Instructions

## Project
MakerMemo. Developers record a short voice update and get evidence-backed LinkedIn/X drafts in English or Hinglish. Never invent facts. No auto-publishing.

## Stack
- Frontend: React + Vite + TypeScript + Tailwind in `frontend/`
- Backend: Python FastAPI in `backend/`
- Supabase later

## Rules
- Secrets only in `backend/.env`, never committed, logged, or sent to the browser.
- Keep routes, provider clients, and schemas in separate modules.
- Never invent facts. No auto-publishing.
- Do not add auth, a database, or draft generation until requested.
