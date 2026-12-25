from fastapi import HTTPException
from fastapi.responses import JSONResponse


class AppError(Exception):
    def __init__(self, status_code: int, code: str, message: str):
        self.status_code = status_code
        self.code = code
        self.message = message
        super().__init__(message)


def app_error_handler(_: object, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": exc.code, "message": exc.message},
    )


def http_error_handler(_: object, exc: HTTPException) -> JSONResponse:
    # Normalize FastAPI/Starlette HTTP errors into a consistent shape.
    detail = exc.detail
    if isinstance(detail, dict) and "code" in detail and "message" in detail:
        content = {"code": str(detail["code"]), "message": str(detail["message"])}
    else:
        content = {"code": "http_error", "message": str(detail)}
    return JSONResponse(status_code=exc.status_code, content=content)


def unhandled_error_handler(_: object, __: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={"code": "internal_error", "message": "An unexpected error occurred."},
    )
