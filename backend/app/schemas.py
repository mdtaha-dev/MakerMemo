from pydantic import BaseModel


class ErrorResponse(BaseModel):
    code: str
    message: str


class TranscribeResponse(BaseModel):
    transcript: str
