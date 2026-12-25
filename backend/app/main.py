from fastapi import FastAPI, HTTPException

from app.errors import AppError, app_error_handler, http_error_handler, unhandled_error_handler
from app.routes.voice import router as voice_router

app = FastAPI(title="MakerMemo API")

app.add_exception_handler(AppError, app_error_handler)
app.add_exception_handler(HTTPException, http_error_handler)
app.add_exception_handler(Exception, unhandled_error_handler)

app.include_router(voice_router, prefix="/api/voice", tags=["voice"])


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
