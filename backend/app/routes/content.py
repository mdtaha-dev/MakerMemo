import re

from fastapi import APIRouter, Depends

from app.clients.sarvam_chat import generate_raw_completion, generate_raw_rewrite
from app.config import get_settings
from app.rate_limit import enforce_rate_limit
from app.schemas import GenerateRequest, GenerateResponse, RewriteRequest, RewriteResponse
from app.services.drafts import build_drafts, repeats_hinglish_transcript

_NUMBER_RE = re.compile(r"\d+(?:[.,]\d+)?%?")
_WORD_RE = re.compile(r"[^\W_]+", re.UNICODE)
_STOPWORDS = {
    "a","an","the","and","or","but","to","for","of","in","on","at","by","with","from",
    "it","its","this","that","these","those","is","are","was","were","be","been","being",
    "i","me","my","we","our","us","you","your","make","more","less","very","bit",
    "please","add","say","mention","include","write","rewrite","edit","change","turn",
    "into","as","about","than","then","so","just","like","keep","same","also","up",
    "shorter","longer","professional","casual","natural","technical","tone","post",
    "linkedin","x","twitter","draft","sentence","word","words","sound","sounds",
    "friendly","formal","simple","clear","concise","punchy","engaging","better",
    "launched","launch","today","yesterday","week","month",
    "exactly","exact","what","when","where","who","why","how","did","done",
    "one","two","three","direct","professional",
}


router = APIRouter(dependencies=[Depends(enforce_rate_limit)])


@router.post("/generate", response_model=GenerateResponse)
async def generate_content(payload: GenerateRequest) -> GenerateResponse:
    settings = get_settings()
    raw = await generate_raw_completion(
        settings=settings,
        request=payload,
        is_acceptable=lambda candidate: not repeats_hinglish_transcript(candidate, payload),
    )
    response = build_drafts(raw, payload)
    return response


def _normalize_text(text: str) -> str:
    return " ".join(_WORD_RE.findall(text.casefold()))


def _unsupported_instruction_detail(request: RewriteRequest) -> str | None:
    evidence_text = " ".join(e.text for e in request.evidence).casefold()
    evidence_numbers = {m.replace(",", "") for m in _NUMBER_RE.findall(evidence_text)}

    for token in _NUMBER_RE.findall(request.instruction):
        norm = token.replace(",", "")
        if norm not in evidence_numbers:
            return f"Not added: your receipts don't mention {token}."

    # Heuristic for missing topical facts (best-effort, conservative).
    keywords = [w for w in _WORD_RE.findall(request.instruction.casefold()) if len(w) > 2 and w not in _STOPWORDS]
    missing = [w for w in keywords if w not in evidence_text]
    # Only surface a clear message when the instruction is clearly asking to add/mention something specific.
    asks_to_add = bool(re.search(r"\b(add|mention|include|say|write)\b", request.instruction.casefold()))
    if asks_to_add and missing:
        # Pick a short, human-readable noun-like token.
        detail = missing[0]
        return f"Not added: your receipts don't mention {detail}."
    return None


@router.post("/rewrite", response_model=RewriteResponse)
async def rewrite_content(payload: RewriteRequest) -> RewriteResponse:
    settings = get_settings()
    generate_like = GenerateRequest(
        evidence=payload.evidence,
        platforms=[payload.platform],
        language=payload.language,
        tone=payload.tone,
        project_name=payload.project_name,
    )
    raw = await generate_raw_rewrite(
        settings=settings,
        request=payload,
        is_acceptable=lambda candidate: not repeats_hinglish_transcript(candidate, generate_like),
    )
    result = build_drafts(raw, generate_like, fallback_hashtags=payload.hashtags)
    draft = next((d for d in result.drafts if d.platform == payload.platform), None)
    unsupported_detail = _unsupported_instruction_detail(payload)

    if draft is None or not draft.content.strip() or not any(s.supported for s in draft.sentences):
        reason = unsupported_detail or "Couldn't apply that edit using only your evidence. Your draft is unchanged."
        if draft and any((s.reason or "").startswith("unsupported_number") for s in draft.sentences):
            # Prefer a concrete number from the instruction when possible.
            num = next((t for t in _NUMBER_RE.findall(payload.instruction)), None)
            reason = f"Not added: your receipts don't mention {num}." if num else "Not added: your receipts don't mention that number."
        elif draft and draft.missing_information and not unsupported_detail:
            reason = "Some details in your edit request weren't in the evidence, so they were left out. Your draft is unchanged."
        return RewriteResponse(draft=None, message=reason)

    no_change = _normalize_text(draft.content) == _normalize_text(payload.content)

    if no_change:
        # If the user asked for an unsupported fact and nothing changed, explain why.
        return RewriteResponse(draft=None, message=unsupported_detail or "No change made.")

    # If the instruction asked for a fact not in evidence, don't apply a rewritten draft.
    if unsupported_detail:
        return RewriteResponse(draft=None, message=unsupported_detail)

    message = result.message
    # If the instruction asked for facts not present in evidence, the prompt
    # tells the model to leave them out and report them as missing_information.
    if draft.missing_information:
        message = "Some details in your edit request weren't in the evidence, so they were left out."
    return RewriteResponse(draft=draft, message=message)

