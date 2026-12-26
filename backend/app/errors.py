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


def validation_error_handler(
    _: object, exc: RequestValidationError
) -> JSONResponse:
    messages = []
    for err in exc.errors():
        msg = str(err.get("msg", "Invalid value"))
        loc = ".".join(str(p) for p in err.get("loc", []) if p != "body")
        messages.append(f"{loc}: {msg}" if loc else msg)
    return JSONResponse(
        status_code=400,
        content={
            "code": "validation_error",
            "message": "Invalid request. " + "; ".join(messages[:3]),
        },
    )


def unhandled_error_handler(_: object, __: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={"code": "internal_error", "message": "An unexpected error occurred."},
    )
