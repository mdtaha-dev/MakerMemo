"""Read-only GitHub REST API client for public repo context.

Only api.github.com is contacted. The user's repo URL is parsed and validated;
it is never fetched directly. Optional GITHUB_TOKEN raises rate limits.
"""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlsplit

import httpx

from app.config import (
    GITHUB_ACCEPT,
    GITHUB_API_BASE,
    GITHUB_API_VERSION,
    GITHUB_COMMIT_COUNT,
    GITHUB_EVIDENCE_PREFIX_RESERVE,
    GITHUB_README_MAX_CHARS,
    GITHUB_TIMEOUT_SECONDS,
)
from app.errors import AppError
from app.schemas import GitHubCommit, GitHubContextResponse

_REPO_PART = re.compile(r"^[A-Za-z0-9_.-]+$")
_MAX_ERROR_BYTES = 4096
_IMAGE_LINE_RE = re.compile(r"^\s*(?:!\[[^\]]*\]\([^)]*\)|\[[^\]]+\]:\s+\S+.*)$")
_BADGE_RE = re.compile(r"\[!?\[[^\]]*\]\([^)]*\)\]\([^)]*\)|!?\[[^\]]*\]\([^)]*badge[^)]*\)", re.IGNORECASE)
_INLINE_IMAGE_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
_MARKDOWN_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]*\)")


def parse_repo_url(repo_url: str) -> tuple[str, str]:
    raw = repo_url.strip()
    try:
        parts = urlsplit(raw)
    except ValueError:
        parts = None
    if parts is None or parts.scheme.lower() != "https" or parts.netloc.lower() != "github.com":
        raise AppError(
            status_code=400,
            code="invalid_repo_url",
            message="Enter a public GitHub repo URL like https://github.com/owner/repo.",
        )

    segments = [seg for seg in parts.path.split("/") if seg]
    if len(segments) < 2:
        raise AppError(
            status_code=400,
            code="invalid_repo_url",
            message="Enter a public GitHub repo URL like https://github.com/owner/repo.",
        )

    owner, repo = segments[0], segments[1]
    if repo.lower().endswith(".git"):
        repo = repo[:-4]
    if not _REPO_PART.fullmatch(owner) or not _REPO_PART.fullmatch(repo):
        raise AppError(
            status_code=400,
            code="invalid_repo_url",
            message="Enter a public GitHub repo URL like https://github.com/owner/repo.",
        )
    # Safety: never allow path tricks to escape the owner/repo API path.
    if "." in (owner, repo) or ".." in (owner, repo):
        raise AppError(
            status_code=400,
            code="invalid_repo_url",
            message="Enter a public GitHub repo URL like https://github.com/owner/repo.",
        )
    return owner, repo


async def fetch_github_context(*, settings, repo_url: str) -> GitHubContextResponse:
    owner, repo = parse_repo_url(repo_url)
    headers = {
        "Accept": GITHUB_ACCEPT,
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
        "User-Agent": "MakerMemo",
    }
    if settings.github_token:
        headers["Authorization"] = f"Bearer {settings.github_token}"

    base = f"{GITHUB_API_BASE}/repos/{owner}/{repo}"
    async with httpx.AsyncClient(timeout=GITHUB_TIMEOUT_SECONDS, follow_redirects=False) as client:
        repo_payload = await _get_json(client, base, headers, owner, repo)
        readme_payload = await _get_json_optional(client, f"{base}/readme", headers, owner, repo)
        commits_payload = await _get_json_commits(
            client,
            f"{base}/commits",
            headers,
            owner,
            repo,
            params={"per_page": str(GITHUB_COMMIT_COUNT)},
        )

    if not isinstance(repo_payload, dict):
        raise _unexpected()
    if not isinstance(commits_payload, list):
        raise _unexpected()

    full_name = repo_payload.get("full_name")
    html_url = repo_payload.get("html_url")
    description = repo_payload.get("description")
    return GitHubContextResponse(
        repo=full_name if isinstance(full_name, str) and full_name else f"{owner}/{repo}",
        url=(
            html_url
            if isinstance(html_url, str) and html_url.startswith("https://github.com/")
            else f"https://github.com/{owner}/{repo}"
        ),
        description=description.strip() if isinstance(description, str) and description.strip() else None,
        readme_excerpt=_readme_excerpt(readme_payload),
        commits=_commits(commits_payload),
    )


async def _get_json(client: httpx.AsyncClient, url: str, headers: dict[str, str], owner: str, repo: str, params: dict[str, str] | None = None) -> Any:
    resp = await _request(client, url, headers, params=params)
    if resp.status_code == 404:
        raise AppError(
            status_code=404,
            code="github_repo_not_found",
            message="That GitHub repo was not found. Check the URL or make sure the repo is public.",
        )
    if resp.status_code in (401, 403):
        raise _github_access_error(resp, owner, repo)
    if resp.status_code >= 400:
        raise _github_http_error(resp)
    return _json_body(resp)

async def _get_json_commits(client: httpx.AsyncClient, url: str, headers: dict[str, str], owner: str, repo: str, params: dict[str, str] | None = None) -> Any:
    resp = await _request(client, url, headers, params=params)
    if resp.status_code == 404:
        raise AppError(
            status_code=404,
            code="github_repo_not_found",
            message="That GitHub repo was not found. Check the URL or make sure the repo is public.",
        )
    # GitHub returns 409 "Git Repository is empty" for repos with no commits.
    if resp.status_code == 409:
        return []
    if resp.status_code in (401, 403):
        raise _github_access_error(resp, owner, repo)
    if resp.status_code >= 400:
        raise _github_http_error(resp)
    return _json_body(resp)


async def _get_json_optional(client: httpx.AsyncClient, url: str, headers: dict[str, str], owner: str, repo: str) -> Any | None:
    resp = await _request(client, url, headers)
    if resp.status_code == 404:
        return None
    if resp.status_code in (401, 403):
        raise _github_access_error(resp, owner, repo)
    if resp.status_code >= 400:
        raise _github_http_error(resp)
    return _json_body(resp)


async def _request(client: httpx.AsyncClient, url: str, headers: dict[str, str], params: dict[str, str] | None = None) -> httpx.Response:
    try:
        return await client.get(url, headers=headers, params=params)
    except httpx.TimeoutException as exc:
        raise AppError(
            status_code=504,
            code="github_timeout",
            message="GitHub took too long to respond. Please try again.",
        ) from exc
    except httpx.HTTPError as exc:
        raise AppError(
            status_code=502,
            code="github_unavailable",
            message="Could not reach GitHub. Please try again.",
        ) from exc


def _json_body(resp: httpx.Response) -> Any:
    try:
        return resp.json()
    except ValueError as exc:
        raise _unexpected() from exc


def _github_access_error(resp: httpx.Response, owner: str, repo: str) -> AppError:
    message = _message(resp).lower()
    remaining = resp.headers.get("x-ratelimit-remaining")
    if resp.status_code == 403 and (remaining == "0" or "rate limit" in message):
        return AppError(
            status_code=429,
            code="github_rate_limited",
            message="GitHub rate limit reached. Try again later, or add a GITHUB_TOKEN on the server.",
        )
    if "private" in message or resp.status_code == 403:
        # GitHub may return 404/403 for private repos; treat as inaccessible.
        return AppError(
            status_code=404,
            code="github_repo_not_found",
            message="That GitHub repo was not found. Check the URL or make sure the repo is public.",
        )
    return AppError(
        status_code=502,
        code="github_error",
        message="GitHub could not return that repo right now. Please try again.",
    )


def _github_http_error(resp: httpx.Response) -> AppError:
    if resp.status_code == 429:
        return AppError(
            status_code=429,
            code="github_rate_limited",
            message="GitHub rate limit reached. Try again later, or add a GITHUB_TOKEN on the server.",
        )
    if resp.status_code >= 500:
        return AppError(
            status_code=502,
            code="github_unavailable",
            message="GitHub could not return that repo right now. Please try again.",
        )
    return AppError(
        status_code=502,
        code="github_error",
        message="GitHub could not return that repo right now. Please try again.",
    )


def _message(resp: httpx.Response) -> str:
    try:
        payload = resp.json()
    except ValueError:
        text = resp.text[:_MAX_ERROR_BYTES]
        return text if isinstance(text, str) else ""
    if isinstance(payload, dict):
        msg = payload.get("message")
        if isinstance(msg, str):
            return msg
    return ""


def _readme_excerpt(payload: Any | None) -> str | None:
    if not isinstance(payload, dict):
        return None
    content = payload.get("content")
    encoding = payload.get("encoding")
    if not isinstance(content, str) or encoding != "base64":
        # Some responses include plain text fields only in other endpoints; be safe.
        text = payload.get("text")
        if isinstance(text, str) and text.strip():
            excerpt = _trim_excerpt(text)
            return excerpt or None
        return None
    try:
        import base64

        raw = base64.b64decode(content, validate=False)
    except Exception:
        return None
    text = raw.decode("utf-8", errors="replace").strip()
    if not text:
        return None
    excerpt = _trim_excerpt(text)
    return excerpt or None


def _clean_readme_text(text: str) -> str:
    cleaned_lines: list[str] = []
    for raw_line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        line = raw_line.strip()
        if not line:
            if cleaned_lines and cleaned_lines[-1]:
                cleaned_lines.append("")
            continue
        if _IMAGE_LINE_RE.match(line):
            continue
        line = _BADGE_RE.sub("", line)
        line = _INLINE_IMAGE_RE.sub("", line)
        line = _MARKDOWN_LINK_RE.sub(r"\1", line)
        line = re.sub(r"<[^>]+>", "", line)
        line = re.sub(r"\s+", " ", line).strip(" -|")
        if not line:
            continue
        cleaned_lines.append(line)
    # Drop a leading lone title-only fragment if it is empty after cleanup.
    return "\n".join(cleaned_lines).strip()


def _trim_excerpt(text: str, max_chars: int = GITHUB_README_MAX_CHARS) -> str:
    # Trim without turning README content into instructions.
    text = _clean_readme_text(text)
    if not text:
        return ""
    # Keep room for a client-side prefix like
    # "README excerpt for owner/repo (project context, not today's work):\n"
    # so the full evidence item still fits MAX_EVIDENCE_TEXT_CHARS.
    max_chars = min(max_chars, GITHUB_README_MAX_CHARS - GITHUB_EVIDENCE_PREFIX_RESERVE)
    if len(text) <= max_chars:
        return text

    limit = max_chars - 1  # leave room for ellipsis
    lines: list[str] = []
    total = 0
    for line in text.split("\n"):
        sep = 1 if lines else 0
        needed = len(line) + sep
        if total + needed <= limit:
            lines.append(line)
            total += needed
            continue
        # Try to fit a partial line at a word boundary.
        remaining = limit - total - sep
        if remaining >= 30:
            snippet = line[:remaining].rstrip()
            cut = snippet.rfind(" ")
            if cut >= 20:
                snippet = snippet[:cut].rstrip()
            if snippet:
                if lines:
                    lines.append(snippet)
                else:
                    lines = [snippet]
                total = len("\n".join(lines))
        break

    excerpt = "\n".join(lines).rstrip()
    if not excerpt:
        snippet = text[:limit].rstrip()
        cut = snippet.rfind(" ")
        excerpt = (snippet[:cut] if cut >= 20 else snippet).rstrip()
    return excerpt + "…"



def _trim_commit_message(
    message: str, max_chars: int = GITHUB_README_MAX_CHARS - GITHUB_EVIDENCE_PREFIX_RESERVE
) -> str:
    # Use the first line (commit subject) and trim to a safe length.
    first_line = message.splitlines()[0] if message.splitlines() else message
    line = " ".join(first_line.split()).strip()
    if not line:
        line = " ".join(message.split()).strip()
    if not line:
        return "(no commit message)"
    if len(line) <= max_chars:
        return line
    limit = max_chars - 1
    snippet = line[:limit].rstrip()
    cut = snippet.rfind(" ")
    if cut >= 20:
        snippet = snippet[:cut].rstrip()
    return snippet + "…"


def _commits(payload: list[Any]) -> list[GitHubCommit]:
    commits: list[GitHubCommit] = []
    for item in payload[:GITHUB_COMMIT_COUNT]:
        if not isinstance(item, dict):
            continue
        sha = item.get("sha")
        html_url = item.get("html_url")
        commit = item.get("commit")
        if not isinstance(sha, str) or not isinstance(html_url, str) or not isinstance(commit, dict):
            continue
        message = commit.get("message")
        message_line = _trim_commit_message(message) if isinstance(message, str) else "(no commit message)"
        author = commit.get("author")
        author_name = author.get("name") if isinstance(author, dict) else None
        author_date = author.get("date") if isinstance(author, dict) else None
        commits.append(
            GitHubCommit(
                sha=sha,
                short_sha=sha[:7],
                message=message_line,
                date=author_date if isinstance(author_date, str) else None,
                author=author_name if isinstance(author_name, str) and author_name.strip() else None,
                html_url=html_url,
            )
        )
    return commits


def _unexpected() -> AppError:
    return AppError(
        status_code=502,
        code="github_invalid_response",
        message="GitHub returned an unexpected response. Please try again.",
    )
