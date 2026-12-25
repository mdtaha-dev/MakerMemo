from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.config import (
    MAX_EVIDENCE_ID_CHARS,
    MAX_EVIDENCE_ITEMS,
    MAX_EVIDENCE_TEXT_CHARS,
    MAX_MISSING_INFO_ITEMS,
    MAX_PLATFORMS,
    MAX_SENTENCES_PER_DRAFT,
)

Platform = Literal["linkedin", "x"]
Language = Literal["english", "hinglish"]
Tone = Literal["natural", "professional", "casual", "technical"]


class ErrorResponse(BaseModel):
    code: str
    message: str


class TranscribeResponse(BaseModel):
    transcript: str


class EvidenceItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=MAX_EVIDENCE_ID_CHARS)
    type: str = Field(min_length=1, max_length=40)
    text: str = Field(min_length=1, max_length=MAX_EVIDENCE_TEXT_CHARS)


class GenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    evidence: list[EvidenceItem] = Field(min_length=1, max_length=MAX_EVIDENCE_ITEMS)
    platforms: list[Platform] = Field(min_length=1, max_length=MAX_PLATFORMS)
    language: Language
    tone: Tone


class RawSentence(BaseModel):
    text: str
    evidence_ids: list[str] = Field(default_factory=list)


class RawDraft(BaseModel):
    platform: Platform
    sentences: list[RawSentence] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)


class RawCompletion(BaseModel):
    drafts: list[RawDraft] = Field(default_factory=list)


class Sentence(BaseModel):
    text: str
    evidence_ids: list[str]
    supported: bool
    reason: str | None = None


class Draft(BaseModel):
    platform: Platform
    sentences: list[Sentence]
    content: str
    facts_used: list[str]
    missing_information: list[str]
    over_limit: bool = False
    warnings: list[str] = Field(default_factory=list)


class GenerateResponse(BaseModel):
    drafts: list[Draft]
    message: str | None = None
