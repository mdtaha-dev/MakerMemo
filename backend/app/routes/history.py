from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Response

from app.auth import AuthContext, require_user
from app.clients import supabase as sb
from app.config import get_settings
from app.errors import AppError
from app.schemas import (
    CheckInCreateRequest,
    CheckInDetail,
    CheckInSummary,
    DraftUpdateRequest,
    SavedDraft,
    SavedDraftRecord,
    SavedEvidenceRecord,
)

router = APIRouter(dependencies=[Depends(require_user)])


def _as_list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def _summary(row: dict, platforms: list[str] | None = None) -> CheckInSummary:
    plats = [p for p in (platforms or []) if p in ("linkedin", "x")]
    return CheckInSummary(
        id=str(row.get("id", "")),
        project_id=str(row.get("project_id") or ""),
        transcript=str(row.get("transcript") or ""),
        language="english",
        tone="natural",
        created_at=row.get("created_at"),
        draft_platforms=plats,
    )


def _evidence_record(row: dict) -> SavedEvidenceRecord:
    meta = row.get("meta")
    return SavedEvidenceRecord(
        id=str(row.get("id", "")),
        check_in_id=str(row.get("check_in_id", "")),
        ref=str(row.get("ref") or ""),
        type=row.get("type"),
        text=str(row.get("text") or ""),
        source_url=row.get("source_url") if isinstance(row.get("source_url"), str) else None,
        storage_path=row.get("storage_path") if isinstance(row.get("storage_path"), str) else None,
        meta=meta if isinstance(meta, dict) else {},
    )


def _draft_record(row: dict) -> SavedDraftRecord:
    sentences_raw = row.get("sentences")
    sentences = []
    for s in _as_list(sentences_raw):
        if isinstance(s, dict):
            sentences.append(
                {
                    "text": str(s.get("text") or ""),
                    "evidence_ids": [str(x) for x in _as_list(s.get("evidence_ids")) if isinstance(x, (str, int))],
                    "supported": bool(s.get("supported")),
                    "reason": s.get("reason") if isinstance(s.get("reason"), str) else None,
                }
            )
    content = str(row.get("content") or "")
    platform = row.get("platform")
    return SavedDraftRecord(
        id=str(row.get("id", "")),
        check_in_id=str(row.get("check_in_id", "")),
        platform=platform,
        content=content,
        sentences=sentences,  # type: ignore[arg-type]
        facts_used=[str(x) for x in _as_list(row.get("facts_used"))],
        missing_information=[str(x) for x in _as_list(row.get("missing_information"))],
        warnings=[],
        hashtags=(t if (t := content.rsplit("\n\n", 1)[-1].split()) and all(w.startswith("#") for w in t) else []),
        over_limit=(platform == "x" and len(content) > 280),
        status=str(row.get("status") or "draft"),
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def _detail(check_in: dict, evidence: list[Any], drafts: list[Any]) -> CheckInDetail:
    draft_rows = [d for d in drafts if isinstance(d, dict)]
    # Keep latest draft per platform (history shows latest revision).
    latest_by_platform: dict[str, dict] = {}
    for d in draft_rows:
        platform = str(d.get("platform") or "")
        if not platform:
            continue
        prev = latest_by_platform.get(platform)
        if prev is None or str(d.get("created_at") or "") >= str(prev.get("created_at") or ""):
            latest_by_platform[platform] = d
    # preserve stable order linkedin then x then others
    ordered: list[dict] = []
    for p in ("linkedin", "x"):
        if p in latest_by_platform:
            ordered.append(latest_by_platform[p])
    for p, d in latest_by_platform.items():
        if p not in ("linkedin", "x"):
            ordered.append(d)
    return CheckInDetail(
        **_summary(check_in, [str(d.get("platform")) for d in ordered if d.get("platform")]).model_dump(),
        evidence=[_evidence_record(e) for e in evidence if isinstance(e, dict)],
        drafts=[_draft_record(d) for d in ordered],
    )


@router.get("/check-ins", response_model=list[CheckInSummary])
async def list_check_ins(
    project_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_user),
) -> list[CheckInSummary]:
    settings = get_settings()
    params = {
        "select": "id,project_id,transcript,created_at,content_drafts(platform)",
        "order": "created_at.desc",
    }
    if project_id:
        params["project_id"] = f"eq.{project_id}"
    rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="GET",
        path="check_ins",
        params=params,
    )
    out: list[CheckInSummary] = []
    for row in _as_list(rows):
        if not isinstance(row, dict):
            continue
        drafts = [d.get("platform") for d in _as_list(row.get("content_drafts")) if isinstance(d, dict)]
        out.append(_summary(row, [p for p in drafts if isinstance(p, str)]))
    return out


@router.post("/check-ins", response_model=CheckInDetail, status_code=201)
async def create_check_in(
    payload: CheckInCreateRequest, auth: AuthContext = Depends(require_user)
) -> CheckInDetail:
    settings = get_settings()
    if not payload.project_id:
        raise AppError(400, "project_required", "Pick a project before saving a check-in.")

    check_in_rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="POST",
        path="check_ins",
        params={"select": "*"},
        body={
            "user_id": auth.user_id,
            "project_id": payload.project_id,
            "transcript": payload.transcript,
        },
        prefer="return=representation",
    )
    row = check_in_rows[0] if isinstance(check_in_rows, list) and check_in_rows and isinstance(check_in_rows[0], dict) else None
    if not row:
        raise AppError(502, "supabase_error", "Could not save the check-in.")
    check_in_id = str(row["id"])

    evidence_rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="POST",
        path="evidence",
        params={"select": "*"},
        body=[
            {
                "check_in_id": check_in_id,
                "user_id": auth.user_id,
                "ref": item.ref,
                "type": item.type,
                "text": item.text,
                "source_url": item.source_url,
                "storage_path": item.storage_path,
                "meta": item.meta,
            }
            for item in payload.evidence
        ],
        prefer="return=representation",
    )

    draft_rows: Any = []
    if payload.drafts:
        draft_rows = await sb.rest(
            settings=settings,
            access_token=auth.access_token,
            method="POST",
            path="content_drafts",
            params={"select": "*"},
            body=[
                {
                    "check_in_id": check_in_id,
                    "user_id": auth.user_id,
                    "platform": d.platform,
                    "content": d.content,
                    "sentences": [s.model_dump() for s in d.sentences],
                    "facts_used": d.facts_used,
                    "missing_information": d.missing_information,
                    "status": "draft",
                }
                for d in payload.drafts
            ],
            prefer="return=representation",
        )

    return _detail(row, _as_list(evidence_rows), _as_list(draft_rows))


@router.get("/check-ins/{check_in_id}", response_model=CheckInDetail)
async def get_check_in(check_in_id: str, auth: AuthContext = Depends(require_user)) -> CheckInDetail:
    settings = get_settings()
    rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="GET",
        path="check_ins",
        params={"select": "*", "id": f"eq.{check_in_id}", "limit": "1"},
    )
    row = rows[0] if isinstance(rows, list) and rows and isinstance(rows[0], dict) else None
    if not row:
        raise AppError(404, "not_found", "Check-in not found.")
    evidence = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="GET",
        path="evidence",
        params={"select": "*", "check_in_id": f"eq.{check_in_id}", "order": "created_at.asc"},
    )
    drafts = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="GET",
        path="content_drafts",
        params={"select": "*", "check_in_id": f"eq.{check_in_id}", "order": "created_at.asc"},
    )
    return _detail(row, _as_list(evidence), _as_list(drafts))


@router.delete("/check-ins/{check_in_id}", status_code=204)
async def delete_check_in(check_in_id: str, auth: AuthContext = Depends(require_user)) -> Response:
    settings = get_settings()
    await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="DELETE",
        path="check_ins",
        params={"id": f"eq.{check_in_id}", "user_id": f"eq.{auth.user_id}"},
        prefer="return=minimal",
    )
    return Response(status_code=204)


@router.patch("/drafts/{draft_id}", response_model=SavedDraftRecord)
async def update_draft(
    draft_id: str, payload: DraftUpdateRequest, auth: AuthContext = Depends(require_user)
) -> SavedDraftRecord:
    settings = get_settings()
    rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="PATCH",
        path="content_drafts",
        params={"select": "*", "id": f"eq.{draft_id}", "user_id": f"eq.{auth.user_id}"},
        body={
            "content": payload.content,
            "sentences": [s.model_dump() for s in payload.sentences],
            "facts_used": payload.facts_used,
            "missing_information": payload.missing_information,
        },
        prefer="return=representation",
    )
    row = rows[0] if isinstance(rows, list) and rows and isinstance(rows[0], dict) else None
    if not row:
        raise AppError(404, "not_found", "Draft not found.")
    return _draft_record(row)


@router.post("/check-ins/{check_in_id}/drafts", response_model=SavedDraftRecord, status_code=201)
async def create_draft_revision(
    check_in_id: str, payload: SavedDraft, auth: AuthContext = Depends(require_user)
) -> SavedDraftRecord:
    """Insert a new draft revision (used by voice edit). Latest per platform is shown by history."""
    settings = get_settings()
    # Ensure check-in belongs to user.
    checkins = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="GET",
        path="check_ins",
        params={"select": "id", "id": f"eq.{check_in_id}", "user_id": f"eq.{auth.user_id}", "limit": "1"},
    )
    if not (isinstance(checkins, list) and checkins):
        raise AppError(404, "not_found", "Check-in not found.")
    rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="POST",
        path="content_drafts",
        params={"select": "*"},
        body={
            "check_in_id": check_in_id,
            "user_id": auth.user_id,
            "platform": payload.platform,
            "content": payload.content,
            "sentences": [s.model_dump() for s in payload.sentences],
            "facts_used": payload.facts_used,
            "missing_information": payload.missing_information,
            "status": payload.status or "draft",
        },
        prefer="return=representation",
    )
    row = rows[0] if isinstance(rows, list) and rows and isinstance(rows[0], dict) else None
    if not row:
        raise AppError(502, "supabase_error", "Could not save the draft revision.")
    return _draft_record(row)


@router.delete("/drafts/{draft_id}", status_code=204)
async def delete_draft(draft_id: str, auth: AuthContext = Depends(require_user)) -> Response:
    settings = get_settings()
    await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="DELETE",
        path="content_drafts",
        params={"id": f"eq.{draft_id}", "user_id": f"eq.{auth.user_id}"},
        prefer="return=minimal",
    )
    return Response(status_code=204)
