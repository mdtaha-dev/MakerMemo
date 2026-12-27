import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import is_production
from app.errors import (
    AppError,
    app_error_handler,
    http_error_handler,
    unhandled_error_handler,
    validation_error_handler,
)
from app.routes.config import router as config_router
from app.routes.content import router as content_router
from app.routes.github import router as github_router
from app.routes.history import router as history_router
from app.routes.me import router as me_router
from app.routes.projects import router as projects_router
from app.routes.voice import router as voice_router


def _static_dir() -> Path | None:
    configured = os.getenv("STATIC_DIR", "").strip()
    path = (
        Path(configured)
        if configured
        else Path(__file__).resolve().parents[1] / "static"
    )
    return path if path.is_dir() else None


def _not_found() -> JSONResponse:
    return JSONResponse(
        status_code=404,
        content={"code": "not_found", "message": "Not found."},
    )


def create_app() -> FastAPI:
    production = is_production()
    application = FastAPI(
        title="MakerMemo API",
        docs_url=None if production else "/docs",
        redoc_url=None if production else "/redoc",
        openapi_url=None if production else "/openapi.json",
    )

    application.add_exception_handler(AppError, app_error_handler)
    application.add_exception_handler(HTTPException, http_error_handler)
    # Starlette's own 404/405 errors are not subclasses of FastAPI.HTTPException.
    application.add_exception_handler(StarletteHTTPException, http_error_handler)
    application.add_exception_handler(RequestValidationError, validation_error_handler)
    application.add_exception_handler(Exception, unhandled_error_handler)

    application.include_router(config_router, prefix="/api", tags=["config"])
    application.include_router(voice_router, prefix="/api/voice", tags=["voice"])
    application.include_router(content_router, prefix="/api/content", tags=["content"])
    application.include_router(github_router, prefix="/api/github", tags=["github"])
    application.include_router(me_router, prefix="/api", tags=["me"])
    application.include_router(projects_router, prefix="/api", tags=["projects"])
    application.include_router(history_router, prefix="/api", tags=["history"])

    @application.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @application.get("/api/{full_path:path}", include_in_schema=False)
    async def api_not_found(full_path: str, _: Request):
        # Unknown API routes must never fall through to the SPA index.html.
        return _not_found()

    static = _static_dir()
    if static is not None:
        root = static.resolve()

        @application.get("/{full_path:path}", include_in_schema=False)
        async def serve_frontend(full_path: str, _: Request):
            path = full_path.lstrip("/")
            if production and path in {"docs", "redoc", "openapi.json"}:
                return _not_found()

            candidate = (root / path).resolve()
            try:
                candidate.relative_to(root)
            except ValueError:
                return _not_found()

            if path and candidate.is_file():
                headers = (
                    {"Cache-Control": "public, max-age=31536000, immutable"}
                    if path.startswith("assets/")
                    else None
                )
                return FileResponse(candidate, headers=headers)

            index = root / "index.html"
            if index.is_file():
                return FileResponse(index, headers={"Cache-Control": "no-cache"})
            return _not_found()

    return application


app = create_app()
