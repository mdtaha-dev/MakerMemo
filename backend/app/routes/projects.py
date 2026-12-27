from __future__ import annotations

from fastapi import APIRouter, Depends, Response

from app.auth import AuthContext, require_user
from app.clients import supabase as sb
from app.config import get_settings
from app.errors import AppError
from app.schemas import Project, ProjectCreateRequest, ProjectUpdateRequest

router = APIRouter(dependencies=[Depends(require_user)])


def _row(row: dict) -> Project:
    return Project(
        id=str(row.get("id", "")),
        name=str(row.get("name") or ""),
        description=row.get("description") if isinstance(row.get("description"), str) else None,
        github_repo=row.get("github_repo") if isinstance(row.get("github_repo"), str) else None,
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


@router.get("/projects", response_model=list[Project])
async def list_projects(auth: AuthContext = Depends(require_user)) -> list[Project]:
    settings = get_settings()
    rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="GET",
        path="projects",
        params={"select": "*", "order": "updated_at.desc"},
    )
    if not isinstance(rows, list):
        return []
    return [_row(r) for r in rows if isinstance(r, dict)]


@router.post("/projects", response_model=Project, status_code=201)
async def create_project(
    payload: ProjectCreateRequest, auth: AuthContext = Depends(require_user)
) -> Project:
    settings = get_settings()
    rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="POST",
        path="projects",
        params={"select": "*"},
        body={
            "user_id": auth.user_id,
            "name": payload.name.strip(),
            "description": payload.description.strip() if isinstance(payload.description, str) else None,
            "github_repo": payload.github_repo.strip() if isinstance(payload.github_repo, str) and payload.github_repo.strip() else None,
        },
        prefer="return=representation",
    )
    row = rows[0] if isinstance(rows, list) and rows and isinstance(rows[0], dict) else None
    if not row:
        raise AppError(502, "supabase_error", "Could not create the project.")
    return _row(row)


@router.patch("/projects/{project_id}", response_model=Project)
async def update_project(
    project_id: str,
    payload: ProjectUpdateRequest,
    auth: AuthContext = Depends(require_user),
) -> Project:
    settings = get_settings()
    rows = await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="PATCH",
        path="projects",
        params={"select": "*", "id": f"eq.{project_id}", "user_id": f"eq.{auth.user_id}"},
        body={
            "name": payload.name.strip(),
            "description": payload.description.strip() if isinstance(payload.description, str) else None,
            "github_repo": payload.github_repo.strip() if isinstance(payload.github_repo, str) and payload.github_repo.strip() else None,
        },
        prefer="return=representation",
    )
    row = rows[0] if isinstance(rows, list) and rows and isinstance(rows[0], dict) else None
    if not row:
        raise AppError(404, "not_found", "Project not found.")
    return _row(row)


@router.delete("/projects/{project_id}", status_code=204)
async def delete_project(project_id: str, auth: AuthContext = Depends(require_user)) -> Response:
    settings = get_settings()
    await sb.rest(
        settings=settings,
        access_token=auth.access_token,
        method="DELETE",
        path="projects",
        params={"id": f"eq.{project_id}", "user_id": f"eq.{auth.user_id}"},
        prefer="return=minimal",
    )
    return Response(status_code=204)
