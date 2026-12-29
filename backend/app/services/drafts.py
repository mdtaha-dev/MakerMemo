"""Code-level fact checks and deterministic draft assembly.

We never trust model-produced `content` or unverified evidence IDs:
- leftover ID references and their attribution phrases are removed before checks;
- unknown evidence IDs are dropped;
- a sentence with no valid ID is unsupported;
- a sentence containing a number absent from its cited evidence is unsupported;
- `content` and `facts_used` are built in code from supported sentences only;
- X drafts over 280 characters are flagged;
- if no sentence is supported, a clear message is returned instead of empty drafts.
"""

import re

from app.config import (
    MAX_MISSING_INFO_ITEMS,
    MAX_SENTENCES_PER_DRAFT,
    X_MAX_CHARS,
)
from app.schemas import (
    Draft,
    GenerateRequest,
    GenerateResponse,
    Platform,
    RawCompletion,
    RawDraft,
    Sentence,
)

NO_SUPPORTED_DRAFT_MESSAGE = "Couldn't create a supported draft. Try again or add detail"

_NUMBER_RE = re.compile(r"\d+(?:[.,]\d+)?%?")
# Indic vowel signs, virama and other combining marks are not matched by \w in
# Python's re, so include them (and ZWJ/ZWNJ) to keep words from splitting.
_COMBINING_MARKS = (
    r"\u0300-\u036f"
    r"\u0900-\u0903\u093a-\u093c\u093e-\u094f\u0951-\u0957\u0962-\u0963"
    r"\u0b01-\u0b03\u0b3c\u0b3e-\u0b44\u0b47-\u0b48\u0b4b-\u0b4d\u0b55-\u0b57\u0b62-\u0b63\u0b82\u0bbe-\u0bc2\u0bc6-\u0bc8\u0bca-\u0bcd\u0bd7"
    r"\u0c81-\u0c83\u0cbc\u0cbe-\u0cc4\u0cc6-\u0cc8\u0cca-\u0ccd\u0cd5-\u0cd6"
    r"\u0d00-\u0d03\u0d3b-\u0d3c\u0d3e-\u0d44\u0d46-\u0d48\u0d4a-\u0d4d\u0d57\u0d62-\u0d63"
    r"\u200c\u200d"
)
_WORD_RE = re.compile(rf"(?:[^\W_]|[{_COMBINING_MARKS}])+")
_FILLER_PHRASES_RE = re.compile(
    r"\b(?:you know|i mean|kind of|sort of|you see)\b", re.IGNORECASE
)
_FILLER_WORDS = frozenset(
    {
        "uh", "um", "umm", "er", "ah", "like", "so", "right", "actually",
        "basically", "literally", "bas", "matlab", "yaar", "bhai",
    }
)
# Guard against third-person or impersonal voice even when the model ignores
# the first-person prompt rule (especially in "professional" tone).
_THIRD_PERSON_RE = re.compile(
    r"\b(?:the\s+(?:team|developer|engineer|author|company|update|release|post)\b"
    r"|our\s+team\b"
    r"|(?:the\s+)?(?:update|release|post)\s+includes\b"
    r"|they\b|their\b|them\b|he\b|she\b|his\b|her\b)",
    re.IGNORECASE,
)
# Guard against raw git metadata leaking into publishable post prose.
_COMMIT_WORD_RE = re.compile(
    r"\b(?:commit|commits|committed|committing)\b", re.IGNORECASE
)
_COMMIT_HASH_RE = re.compile(
    r"(?<![A-Za-z0-9])(?=[0-9a-f]*\d)[0-9a-f]{7,40}(?![A-Za-z0-9])",
    re.IGNORECASE,
)
_EVIDENCE_OWNER_REPO_RE = re.compile(
    r"(?:\bCommit\s+[0-9a-f]+\s+in\s+|README\s+excerpt\s+for\s+)"
    r"([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)",
    re.IGNORECASE,
)
_GENERIC_OWNER_REPO_RE = re.compile(
    r"(?:(?<![A-Za-z0-9_.-])[A-Za-z0-9][A-Za-z0-9_.-]*[-_.][A-Za-z0-9_.-]*/[A-Za-z0-9_.-]+"
    r"|(?<![A-Za-z0-9_.-])[A-Za-z0-9_.-]+/[A-Za-z0-9][A-Za-z0-9_.-]*[-_.][A-Za-z0-9_.-]*)"
)


_FUTURE_PLAN_RE = re.compile(
    r"\b(?:i\s+plan\s+to|we\s+plan\s+to|planning\s+to|plan\s+to|plans\s+to"
    r"|i\s+will|we\s+will|i'll|we'll|going\s+to|gonna"
    r"|next\s+i|next\s+we|up\s+next|next\s+step|next\s+steps"
    r"|will\s+(?:add|build|fix|ship|merge|deploy|work|test|update|improve|launch|release|polish|write)"
    r"|tomorrow|upcoming|soon|later\s+i|later\s+we)\b"
    r"|\bnext[.!?,;:]?$",
    re.IGNORECASE,
)

# Native-script future/plan markers for Tamil, Kannada and Malayalam. Uses
# whitespace/punctuation boundaries rather than \b because words often end in a
# combining virama (which is non-word for \b).
_INDIC_BOUNDARY_LEFT = r"(?<![^\s.,!?;:()\[\]\"'])"
_INDIC_BOUNDARY_RIGHT = r"(?![^\s.,!?;:()\[\]\"'])"
_FUTURE_PLAN_INDIC_RE = re.compile(
    _INDIC_BOUNDARY_LEFT
    + r"(?:"
    # Tamil
    r"அடுத்ததாக|அடுத்த\s+படியாக|திட்டமிட்டு|திட்டம்|செய்வேன்|செய்வோம்|"
    r"செய்யப்?\s*போகிறேன்|செய்யப்?\s*போகிறோம்|செய்யப்?\s*போகும்|நாளை|விரைவில்|"
    # Kannada
    r"ಮುಂದಿನ|ಯೋಜನೆ|ಯೋಜಿಸಿದ್ದೇನೆ|ಮಾಡುವೆನು|ಮಾಡುವೆವು|ಮಾಡಲು\s+ಹೊರಟಿದ್ದೇನೆ|ನಾಳೆ|ಶೀಘ್ರದಲ್ಲಿ|"
    # Malayalam (future verbs also end in the suffix -ും)
    r"അടുത്തതായി|പദ്ധതി|ചെയ്യാൻ\s+പോകുന്നു|ചെയ്യാൻ\s+ഉദ്ദേശിക്കുന്നു|നാളെ|ഉടൻ"
    r")"
    + _INDIC_BOUNDARY_RIGHT
    + r"|(?<=[\u0d15-\u0d3a])ും"
    + _INDIC_BOUNDARY_RIGHT
)


def _has_commit_metadata(text: str, evidence_texts: dict[str, str]) -> bool:
    if _COMMIT_WORD_RE.search(text) or _COMMIT_HASH_RE.search(text):
        return True
    if _GENERIC_OWNER_REPO_RE.search(text):
        return True
    lowered = text.casefold()
    for ev_text in evidence_texts.values():
        for match in _EVIDENCE_OWNER_REPO_RE.finditer(ev_text):
            repo_path = match.group(1).casefold()
            if repo_path and repo_path in lowered:
                return True
    return False
_MAX_MISSING_ITEM_CHARS = 240
_MAX_FACT_SNIPPET_CHARS = 300
_MAX_HASHTAGS: dict[Platform, int] = {"linkedin": 5, "x": 2}
_HASHTAG_ASCII_RE = re.compile(r"^[A-Za-z][A-Za-z0-9]*$")
_THIN_EVIDENCE_WORD_LIMIT = 20
_THIN_EVIDENCE_QUESTIONS = (
    "What problem did this solve?",
    "What changed or got better?",
    "What's next?",
)
_TAG_STOPWORDS = frozenset(
    {
        "the", "and", "for", "with", "that", "this", "from", "into", "about",
        "today", "yesterday", "just", "some", "very", "also", "been", "have",
        "has", "had", "will", "would", "could", "should", "your", "their",
        "what", "when", "where", "which", "while", "then", "than", "more",
        "less", "bit", "little", "fixed", "added", "built", "made", "done",
        "did", "work", "worked", "working", "commit", "readme", "excerpt",
        "project", "context", "not", "todays", "aaj", "thoda", "kaam", "kiya",
        "aur", "bhi", "hai", "tha", "mein", "pe", "par", "ko", "se", "bas",
        "abhi", "nahi", "kuch", "sab", "hum", "mera", "mere", "app", "our",
    }
)


def _allowed_tag_keys(
    evidence_texts: dict[str, str],
    project_name: str | None = None,
) -> set[str]:
    allowed = {"buildinpublic"}

    def add_source(text: str) -> None:
        words = [w for w in re.findall(r"[A-Za-z0-9]+", text) if len(w) >= 2]
        for word in words:
            key = word.casefold()
            if key not in _TAG_STOPWORDS:
                allowed.add(key)
        for i in range(len(words) - 1):
            a, b = words[i].casefold(), words[i + 1].casefold()
            if a not in _TAG_STOPWORDS or b not in _TAG_STOPWORDS:
                allowed.add(a + b)

    if project_name and project_name.strip():
        compact = re.sub(r"[^A-Za-z0-9]+", "", project_name).casefold()
        if len(compact) >= 2:
            allowed.add(compact)
        add_source(project_name)

    for text in evidence_texts.values():
        add_source(text)
    return allowed


def filter_hashtags(
    *,
    candidates: list[str],
    platform: Platform,
    evidence_texts: dict[str, str],
    project_name: str | None = None,
) -> list[str]:
    """Keep only emoji-free hashtags traceable to project name, evidence, or #BuildInPublic."""
    allowed = _allowed_tag_keys(evidence_texts, project_name)
    limit = _MAX_HASHTAGS[platform]
    result: list[str] = []
    seen: set[str] = set()

    for raw_tag in candidates:
        if not isinstance(raw_tag, str):
            continue
        cleaned = raw_tag.strip()
        if cleaned.startswith("#"):
            cleaned = cleaned[1:]
        if not cleaned or not _HASHTAG_ASCII_RE.fullmatch(cleaned):
            continue
        key = cleaned.casefold()
        if key not in allowed or key in seen:
            continue
        seen.add(key)
        result.append("#BuildInPublic" if key == "buildinpublic" else f"#{cleaned}")
        if len(result) >= limit:
            break
    return result


def _is_thin_evidence(evidence_list: list) -> bool:
    if len(evidence_list) != 1:
        return False
    words = _WORD_RE.findall(evidence_list[0].text)
    return len(words) < _THIN_EVIDENCE_WORD_LIMIT


def _canonical_number(token: str) -> str:
    """Normalize '1,200', '05', '50%' -> '1200', '5', '50'."""
    cleaned = token.rstrip("%").replace(",", "")
    if "." in cleaned:
        whole, frac = cleaned.split(".", 1)
        whole = whole.lstrip("0") or "0"
        return f"{whole}.{frac.rstrip('0')}" if frac.rstrip("0") else whole
    return cleaned.lstrip("0") or "0"


def _numbers(text: str) -> set[str]:
    return {_canonical_number(m) for m in _NUMBER_RE.findall(text)}


def _dedupe(values: list[str]) -> list[str]:
    seen: set[str] = set()
    ordered: list[str] = []
    for value in values:
        if value not in seen:
            seen.add(value)
            ordered.append(value)
    return ordered


_HINGLISH_WORDS = frozenset(
    {
        "aaj", "kal", "kiya", "kia", "kari", "kar", "karna", "karke", "ki", "ke", "ka",
        "hai", "hain", "tha", "thi", "the", "hoga", "raha", "rahi", "bhi", "thoda",
        "thodi", "kaam", "aur", "mein", "pe", "par", "ko", "se", "liya", "diya",
        "bana", "banaya", "gaya", "chala", "abhi", "nahi", "yaar", "bhai", "bas",
        "matlab", "mujhe", "mera", "mere", "hum", "sab", "kuch", "naya", "purana",
        "dekha", "bata", "sun", "mil", "mila", "accha", "acha",
    }
)


def _normalize_prose(text: str) -> str:
    """Canonical form for comparing a draft against evidence prose.

    Ignores filler words so a draft that only strips a filler ("So", "like",
    "uh", "bas", "matlab") still counts as a copy of the source prose.
    """
    cleaned = _FILLER_PHRASES_RE.sub(" ", text.casefold())
    return " ".join(w for w in _WORD_RE.findall(cleaned) if w not in _FILLER_WORDS)


def _is_hinglish(text: str) -> bool:
    words = set(_WORD_RE.findall(text.casefold()))
    return len(words & _HINGLISH_WORDS) >= 2


def repeats_hinglish_transcript(raw: RawCompletion, request: GenerateRequest) -> bool:
    """True when an English draft only repeats a Hinglish transcript."""
    if request.language != "english":
        return False
    hinglish_transcripts = {
        _normalize_prose(item.text)
        for item in request.evidence
        if item.type == "transcript" and _is_hinglish(item.text)
    }
    if not hinglish_transcripts:
        return False
    return any(
        draft.content.strip()
        and _normalize_prose(draft.content) in hinglish_transcripts
        for draft in build_drafts(raw, request).drafts
    )


def _clean_sentence_text(text: str, known_ids: list[str]) -> str:
    """Strip leftover evidence-ID references and attribution phrases around them.

    Examples (with known ID `ev_1`):
      "Today I worked a bit, as noted in ev_1." -> "Today I worked a bit."
      "I fixed the bug per ev_1."               -> "I fixed the bug."
      "As noted in ev_1, I fixed the bug."      -> "I fixed the bug."
    """
    cleaned = text.strip()
    if not known_ids:
        return cleaned

    id_alt = "|".join(
        re.escape(eid) for eid in sorted(set(known_ids), key=len, reverse=True)
    )
    id_token = r"(?:" + id_alt + r")(?![\w-])"
    # One or more known IDs, optionally listed together or labelled "evidence id".
    id_list = (
        r"(?:evidence\s+)?(?:id\s*[:#]?\s*)?" + id_token
        + r"(?:\s*(?:,|and|&)\s*(?:evidence\s+)?(?:id\s*[:#]?\s*)?" + id_token + r")*"
    )

    attribution = re.compile(
        r"(?:^|,\s*|\s*\(\s*|\s*\[\s*|\s+)"
        r"(?:as\s+(?:noted|stated|mentioned|described)(?:\s+in)?|per|"
        r"according\s+to|cited\s+in|citing|from|see|ref(?:erence)?\s*(?:to)?)\s+"
        + id_list
        + r"\s*(?:\)|\])?",
        re.IGNORECASE,
    )
    standalone = re.compile(
        r"(?:^|,\s*|\s*\(\s*|\s*\[\s*|\s+)" + id_list + r"\s*(?:\)|\])?",
        re.IGNORECASE,
    )

    cleaned = attribution.sub("", cleaned)
    cleaned = standalone.sub("", cleaned)

    # Tidy punctuation/spaces left by removed phrases.
    cleaned = re.sub(r"\s*,\s*([.;:!?])", r"\1", cleaned)
    cleaned = re.sub(r"\s+([.;:!?])", r"\1", cleaned)
    cleaned = re.sub(r"(?:,\s*)+$", "", cleaned)
    cleaned = re.sub(r"^\s*[,;:.!?\s]+", "", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    if cleaned and cleaned[0].islower():
        cleaned = cleaned[0].upper() + cleaned[1:]
    return cleaned


def _fact_snippet(text: str) -> str:
    snippet = " ".join(text.strip().split())
    if len(snippet) > _MAX_FACT_SNIPPET_CHARS:
        return snippet[:_MAX_FACT_SNIPPET_CHARS].rstrip() + "..."
    return snippet


def _assemble_draft(
    *,
    platform: Platform,
    raw: RawDraft | None,
    evidence_texts: dict[str, str],
    evidence_types_by_id: dict[str, str] | None = None,
    project_name: str | None = None,
    fallback_hashtags: list[str] | None = None,
    thin_evidence: bool = False,
    rich_evidence: bool = False,
) -> Draft:
    valid_ids = set(evidence_texts)
    known_ids = list(evidence_texts)
    sentences: list[Sentence] = []

    for raw_sentence in (raw.sentences if raw else [])[:MAX_SENTENCES_PER_DRAFT]:
        # Clean before validation so ID references never trigger the number check.
        text = _clean_sentence_text(raw_sentence.text, known_ids)
        if not text:
            continue

        # Drop unknown evidence IDs before any further check.
        cited_ids = _dedupe([eid for eid in raw_sentence.evidence_ids if eid in valid_ids])
        reason: str | None = None

        if not cited_ids:
            reason = "no_valid_evidence_id"
        else:
            cited_numbers: set[str] = set()
            for eid in cited_ids:
                cited_numbers.update(_numbers(evidence_texts[eid]))
            invented_numbers = _numbers(text) - cited_numbers
            if invented_numbers:
                reason = "unsupported_number: " + ", ".join(sorted(invented_numbers))
            elif _THIRD_PERSON_RE.search(text):
                reason = "third_person_voice"
            elif _has_commit_metadata(text, evidence_texts):
                reason = "commit_metadata"
            elif (
                evidence_types_by_id is not None
                and not any(evidence_types_by_id.get(eid) == "transcript" for eid in cited_ids)
                and (
                    _FUTURE_PLAN_RE.search(text)
                    or _FUTURE_PLAN_INDIC_RE.search(text)
                )
            ):
                reason = "unsupported_future_plan"

        sentences.append(
            Sentence(
                text=text,
                evidence_ids=cited_ids,
                supported=reason is None,
                reason=reason,
            )
        )

    # Content and facts_used are built ONLY from supported sentences.
    supported = [s for s in sentences if s.supported]
    separator = "\n\n" if (platform == "linkedin" and rich_evidence and len(supported) >= 3) else " "
    body_text = separator.join(s.text for s in supported)
    facts_used = _dedupe(
        [
            _fact_snippet(evidence_texts[eid])
            for s in supported
            for eid in s.evidence_ids
        ]
    )

    candidate_tags = (raw.hashtags if raw and raw.hashtags else None) or (fallback_hashtags or [])
    hashtags = filter_hashtags(
        candidates=candidate_tags,
        platform=platform,
        evidence_texts=evidence_texts,
        project_name=project_name,
    ) if supported else []
    content = (
        f"{body_text}\n\n{' '.join(hashtags)}"
        if body_text and hashtags
        else body_text
    )

    missing_information = []
    if raw:
        for item in raw.missing_information[:MAX_MISSING_INFO_ITEMS]:
            cleaned = item.strip()[:_MAX_MISSING_ITEM_CHARS]
            if cleaned:
                missing_information.append(cleaned)
    if thin_evidence and not missing_information:
        missing_information = list(_THIN_EVIDENCE_QUESTIONS)
    elif thin_evidence:
        missing_information = missing_information[:3]

    warnings: list[str] = []
    over_limit = platform == "x" and len(content) > X_MAX_CHARS
    if over_limit:
        warnings.append(
            f"X draft is {len(content)} characters (max {X_MAX_CHARS})."
        )
    dropped = len(sentences) - len(supported)
    if dropped:
        warnings.append(f"Excluded {dropped} unsupported sentence(s) from content.")

    return Draft(
        platform=platform,
        sentences=sentences,
        content=content,
        facts_used=facts_used,
        missing_information=missing_information,
        hashtags=hashtags,
        over_limit=over_limit,
        warnings=warnings,
    )


def build_drafts(
    raw: RawCompletion,
    request: GenerateRequest,
    *,
    fallback_hashtags: list[str] | None = None,
) -> GenerateResponse:
    evidence_texts = {item.id: item.text for item in request.evidence}
    evidence_types_by_id = {item.id: item.type for item in request.evidence}
    evidence_types = set(evidence_types_by_id.values())
    thin_evidence = _is_thin_evidence(request.evidence)
    rich_evidence = "transcript" in evidence_types and "github_commit" in evidence_types
    raw_by_platform: dict[Platform, RawDraft] = {}
    for draft in raw.drafts:
        raw_by_platform.setdefault(draft.platform, draft)

    platforms = _dedupe(request.platforms)
    drafts = [
        _assemble_draft(
            platform=platform,
            raw=raw_by_platform.get(platform),
            evidence_texts=evidence_texts,
            evidence_types_by_id=evidence_types_by_id,
            project_name=getattr(request, "project_name", None),
            fallback_hashtags=fallback_hashtags,
            thin_evidence=thin_evidence,
            rich_evidence=rich_evidence,
        )
        for platform in platforms
    ]
    message = (
        NO_SUPPORTED_DRAFT_MESSAGE
        if all(not d.content for d in drafts)
        else None
    )
    return GenerateResponse(drafts=drafts, message=message)
