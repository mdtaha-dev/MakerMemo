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
Language = Literal["english", "hinglish", "tamil", "kannada", "malayalam"]
Tone = Literal["natural", "professional", "casual", "technical"]
SpeakKey = Literal[
    "drafts_ready",
    "drafts_ready_missing_info",
    "edit_applied",
    "edit_refused",
]


class ErrorResponse(BaseModel):
    code: str
    message: str


class TranscribeResponse(BaseModel):
    transcript: str


class SpeakRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: SpeakKey
    language: Language


class SpeakResponse(BaseModel):
    message: str
    audio: str  # base64-encoded WAV
    content_type: str = "audio/wav"


EvidenceType = Literal["transcript", "github_commit", "github_readme"]


class EvidenceItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=MAX_EVIDENCE_ID_CHARS)
    type: EvidenceType
    text: str = Field(min_length=1, max_length=MAX_EVIDENCE_TEXT_CHARS)


class GenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    evidence: list[EvidenceItem] = Field(min_length=1, max_length=MAX_EVIDENCE_ITEMS)
    platforms: list[Platform] = Field(min_length=1, max_length=MAX_PLATFORMS)
    language: Language
    tone: Tone
    project_name: str | None = Field(default=None, max_length=80)


class RawSentence(BaseModel):
    text: str
    evidence_ids: list[str] = Field(default_factory=list)


class RawDraft(BaseModel):
    platform: Platform
    sentences: list[RawSentence] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    hashtags: list[str] = Field(default_factory=list)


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
    hashtags: list[str] = Field(default_factory=list)
    over_limit: bool = False
    warnings: list[str] = Field(default_factory=list)


class GenerateResponse(BaseModel):
    drafts: list[Draft]
    message: str | None = None


class GitHubContextRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    repo_url: str = Field(min_length=1, max_length=300)


class GitHubCommit(BaseModel):
    sha: str
    short_sha: str
    message: str
    date: str | None = None
    author: str | None = None
    html_url: str


class GitHubContextResponse(BaseModel):
    repo: str
    url: str
    description: str | None = None
    readme_excerpt: str | None = None
    commits: list[GitHubCommit] = Field(default_factory=list)


class ConfigResponse(BaseModel):
    supabase_url: str | None = None
    supabase_publishable_key: str | None = None
    supabase_enabled: bool = False


class Profile(BaseModel):
    id: str
    email: str | None = None
    display_name: str | None = None
    role: str | None = None
    language: Language = "english"
    tone: Tone = "natural"


class ProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, max_length=120)
    role: str | None = Field(default=None, max_length=120)
    language: Language
    tone: Tone


class ProjectCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    github_repo: str | None = Field(default=None, max_length=500)


class ProjectUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    github_repo: str | None = Field(default=None, max_length=500)


class Project(BaseModel):
    id: str
    name: str
    description: str | None = None
    github_repo: str | None = None
    created_at: str | None = None
    updated_at: str | None = None


class SavedEvidenceItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ref: str = Field(min_length=1, max_length=MAX_EVIDENCE_ID_CHARS)
    type: EvidenceType
    text: str = Field(min_length=1, max_length=MAX_EVIDENCE_TEXT_CHARS)
    source_url: str | None = None
    storage_path: str | None = None
    meta: dict[str, object] = Field(default_factory=dict)


class SavedDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    platform: Platform
    content: str = ""
    sentences: list[Sentence] = Field(default_factory=list)
    facts_used: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    over_limit: bool = False
    hashtags: list[str] = Field(default_factory=list)
    status: str = "draft"


class CheckInCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: str = Field(min_length=1)
    transcript: str = Field(min_length=1, max_length=MAX_EVIDENCE_TEXT_CHARS)
    evidence: list[SavedEvidenceItem] = Field(min_length=1, max_length=MAX_EVIDENCE_ITEMS)
    drafts: list[SavedDraft] = Field(default_factory=list, max_length=MAX_PLATFORMS)


class CheckInSummary(BaseModel):
    id: str
    project_id: str
    transcript: str
    language: Language = "english"
    tone: Tone = "natural"
    created_at: str | None = None
    draft_platforms: list[Platform] = Field(default_factory=list)


class SavedDraftRecord(SavedDraft):
    id: str
    check_in_id: str
    created_at: str | None = None
    updated_at: str | None = None


class SavedEvidenceRecord(SavedEvidenceItem):
    id: str
    check_in_id: str


class CheckInDetail(CheckInSummary):
    evidence: list[SavedEvidenceRecord] = Field(default_factory=list)
    drafts: list[SavedDraftRecord] = Field(default_factory=list)


class DraftUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = ""
    sentences: list[Sentence] = Field(default_factory=list)
    facts_used: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    over_limit: bool = False
    hashtags: list[str] = Field(default_factory=list)


class RewriteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    platform: Platform
    content: str = Field(min_length=1, max_length=MAX_EVIDENCE_TEXT_CHARS)
    instruction: str = Field(min_length=1, max_length=500)
    evidence: list[EvidenceItem] = Field(min_length=1, max_length=MAX_EVIDENCE_ITEMS)
    language: Language
    tone: Tone
    project_name: str | None = Field(default=None, max_length=80)
    hashtags: list[str] = Field(default_factory=list)


class RewriteResponse(BaseModel):
    draft: Draft | None = None
    message: str | None = None

