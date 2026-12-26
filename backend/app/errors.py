from fastapi import HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class AppError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        retry_after_seconds: int | None = None,
    ):
        self.status_code = status_code
        self.code = code
        self.message = message
        self.retry_after_seconds = retry_after_seconds
        super().__init__(message)


def app_error_handler(_: object, exc: AppError) -> JSONResponse:
    headers = (
        {"Retry-After": str(exc.retry_after_seconds)}
        if exc.retry_after_seconds is not None
        else None
    )
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": exc.code, "message": exc.message},
        headers=headers,
    )


def http_error_handler(_: object, exc: HTTPException) -> JSONResponse:
    # Normalize FastAPI/Starlette HTTP errors into a consistent shape.
    detail = exc.detail
    if isinstance(detail, dict) and "code" in detail and "message" in detail:
        content = {"code": str(detail["code"]), "message": str(detail["message"])}
    else:
        code = {404: "not_found", 405: "method_not_allowed"}.get(
            exc.status_code, "http_error"
        )
        content = {"code": code, "message": str(detail)}
    return JSONResponse(status_code=exc.status_code, content=content)


def _evidence_item_label(body: object, idx: int) -> str:
    evidence = body.get("evidence") if isinstance(body, dict) else None
    item = evidence[idx] if isinstance(evidence, list) and 0 <= idx < len(evidence) else None
    if not isinstance(item, dict):
        return "One of the selected GitHub items"
    kind = item.get("type")
    item_id = item.get("id")
    if kind == "github_readme" or item_id == "gh_readme":
        return "The README"
    if kind == "github_commit" or (isinstance(item_id, str) and item_id.startswith("gh_commit")):
        return "The selected commit"
    if idx == 0 or kind == "transcript":
        return "The transcript"
    return "One of the selected GitHub items"


def _friendly_validation_message(exc: RequestValidationError) -> str:
    body = getattr(exc, "body", None)
    for err in exc.errors():
        loc = [p for p in err.get("loc", []) if p != "body"]
        if len(loc) >= 3 and loc[0] == "evidence" and isinstance(loc[1], int) and loc[2] == "text":
            idx = loc[1]
            label = _evidence_item_label(body, idx)
            kind = err.get("type", "")
            if kind == "string_too_long":
                if label == "The transcript":
                    return "The transcript is too long to use as proof. Please shorten it."
                if label == "The README":
                    return "The README is too long to use as proof. Unselect it or try another repo."
                if label == "The selected commit":
                    return "The selected commit is too long to use as proof. Unselect it or choose a shorter commit."
                return "One of the selected GitHub items is too long to use as proof. Unselect it or choose a shorter item."
            if kind == "string_too_short":
                return f"{label} is empty. Please check it and try again."
            return "One of the selected proof items is invalid. Please check your transcript or GitHub selection."
        if loc[:1] == ["repo_url"]:
            return "Enter a public GitHub repo URL like https://github.com/owner/repo."
    return "Some of the information you entered is invalid. Please check it and try again."


def validation_error_handler(
    _: object, exc: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=400,
        content={
            "code": "validation_error",
            "message": _friendly_validation_message(exc),
        },
    )


def unhandled_error_handler(_: object, __: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={"code": "internal_error", "message": "An unexpected error occurred."},
    )
