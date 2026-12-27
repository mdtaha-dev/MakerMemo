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
_WORD_RE = re.compile(r"[^\W_]+", re.UNICODE)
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
_MAX_MISSING_ITEM_CHARS = 240
_MAX_FACT_SNIPPET_CHARS = 300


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
    content = " ".join(s.text for s in supported)
    facts_used = _dedupe(
        [
            _fact_snippet(evidence_texts[eid])
            for s in supported
            for eid in s.evidence_ids
        ]
    )

    missing_information = []
    if raw:
        for item in raw.missing_information[:MAX_MISSING_INFO_ITEMS]:
            cleaned = item.strip()[:_MAX_MISSING_ITEM_CHARS]
            if cleaned:
                missing_information.append(cleaned)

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
        over_limit=over_limit,
        warnings=warnings,
    )


def build_drafts(raw: RawCompletion, request: GenerateRequest) -> GenerateResponse:
    evidence_texts = {item.id: item.text for item in request.evidence}
    raw_by_platform: dict[Platform, RawDraft] = {}
    for draft in raw.drafts:
        raw_by_platform.setdefault(draft.platform, draft)

    platforms = _dedupe(request.platforms)
    drafts = [
        _assemble_draft(
            platform=platform,
            raw=raw_by_platform.get(platform),
            evidence_texts=evidence_texts,
        )
        for platform in platforms
    ]
    message = (
        NO_SUPPORTED_DRAFT_MESSAGE
        if all(not d.content for d in drafts)
        else None
    )
    return GenerateResponse(drafts=drafts, message=message)
