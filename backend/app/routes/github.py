from fastapi import APIRouter, Depends

from app.clients.github import fetch_github_context
from app.config import get_settings
from app.rate_limit import enforce_github_rate_limit
from app.schemas import GitHubContextRequest, GitHubContextResponse

router = APIRouter(dependencies=[Depends(enforce_github_rate_limit)])


@router.post("/context", response_model=GitHubContextResponse)
async def github_context(payload: GitHubContextRequest) -> GitHubContextResponse:
    settings = get_settings()
    return await fetch_github_context(settings=settings, repo_url=payload.repo_url)
