import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.main import app
from app.routes.voice import SPEAK_MESSAGES, reset_tts_cache
from app.schemas import ProfileUpdateRequest
from app.services.drafts import _WORD_RE, build_drafts

NEW_LANGUAGES = ("tamil", "kannada", "malayalam")
ALL_LANGUAGES = ("english", "hinglish", *NEW_LANGUAGES)

SAMPLES = {
    "tamil": {
        "script_re": r"[\u0b80-\u0bff]",
        "language_code": "ta-IN",
        "speaker": "vijay_ta_narration",
        "speaker_env": "SARVAM_TTS_SPEAKER_TAMIL",
        "speaker_field": "sarvam_tts_speaker_tamil",
        "script_label": "Tamil native script",
        "transcript": "நான் இன்று MakerMemo-ல் லாகின் பிழையை சரிசெய்தேன், 3 முறை சோதித்தேன்.",
        "expected_words": [
            "நான்", "இன்று", "MakerMemo", "ல்", "லாகின்",
            "பிழையை", "சரிசெய்தேன்", "3", "முறை", "சோதித்தேன்",
        ],
        "done": "நான் இன்று லாகின் பிழையை சரிசெய்தேன்.",
        "done_with_count": "நான் 3 முறை சோதித்தேன்.",
        "plan": "அடுத்ததாக புதிய விசைப்பலகை ஆதரவை செய்வேன்.",
        "rewritten": "இன்று MakerMemo லாகின் பிழையை சரிசெய்தேன்.",
        "thin": "நான் இன்று கொஞ்சம் வேலை செய்தேன்",
        "thin_default_q": True,
    },
    "kannada": {
        "script_re": r"[\u0c80-\u0cff]",
        "language_code": "kn-IN",
        "speaker": "chaitra_kn_conversation",
        "speaker_env": "SARVAM_TTS_SPEAKER_KANNADA",
        "speaker_field": "sarvam_tts_speaker_kannada",
        "script_label": "Kannada native script",
        "transcript": "ನಾನು ಇಂದು MakerMemo ನಲ್ಲಿ ಲಾಗಿನ್ ದೋಷವನ್ನು ಸರಿಪಡಿಸಿದೆ, 3 ಬಾರಿ ಪರೀಕ್ಷಿಸಿದೆ.",
        "expected_words": [
            "ನಾನು", "ಇಂದು", "MakerMemo", "ನಲ್ಲಿ", "ಲಾಗಿನ್",
            "ದೋಷವನ್ನು", "ಸರಿಪಡಿಸಿದೆ", "3", "ಬಾರಿ", "ಪರೀಕ್ಷಿಸಿದೆ",
        ],
        "done": "ನಾನು ಇಂದು ಲಾಗಿನ್ ದೋಷವನ್ನು ಸರಿಪಡಿಸಿದೆ.",
        "done_with_count": "ನಾನು 3 ಬಾರಿ ಪರೀಕ್ಷಿಸಿದೆ.",
        "plan": "ಮುಂದಿನ ಹಂತದಲ್ಲಿ ಹೊಸ ವೈಶಿಷ್ಟ್ಯ ಮಾಡುವೆನು.",
        "rewritten": "ಇಂದು MakerMemo ಲಾಗಿನ್ ದೋಷ ಸರಿಪಡಿಸಿದೆ.",
        "thin": "ನಾನು ಇಂದು ಕೆಲಸ ಮಾಡಿದೆ",
        "thin_default_q": True,
    },
    "malayalam": {
        "script_re": r"[\u0d00-\u0d7f]",
        "language_code": "ml-IN",
        "speaker": "sreejith_ml_customer",
        "speaker_env": "SARVAM_TTS_SPEAKER_MALAYALAM",
        "speaker_field": "sarvam_tts_speaker_malayalam",
        "script_label": "Malayalam native script",
        "transcript": "ഞാൻ ഇന്ന് MakerMemo-ൽ ലോഗിൻ പ്രശ്നം പരിഹരിച്ചു, 3 തവണ പരീക്ഷിച്ചു.",
        "expected_words": [
            "ഞാൻ", "ഇന്ന്", "MakerMemo", "ൽ", "ലോഗിൻ",
            "പ്രശ്നം", "പരിഹരിച്ചു", "3", "തവണ", "പരീക്ഷിച്ചു",
        ],
        "done": "ഞാൻ ഇന്ന് ലോഗിൻ പ്രശ്നം പരിഹരിച്ചു.",
        "done_with_count": "ഞാൻ 3 തവണ പരീക്ഷിച്ചു.",
        "plan": "അടുത്തതായി പുതിയ ഫീച്ചർ ചെയ്യും.",
        "rewritten": "ഇന്ന് MakerMemo ലോഗിൻ പ്രശ്നം പരിഹരിച്ചു.",
        "thin": "ഞാൻ ഇന്ന് അല്പം ജോലി ചെയ്തു",
        "thin_default_q": True,
    },
}


class _MockResponse:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self._payload = payload
        self.text = json.dumps(payload or {})

    def json(self):
        return self._payload


def _chat_completion(drafts: list[dict]) -> _MockResponse:
    return _MockResponse(
        200,
        {
            "choices": [
                {
                    "index": 0,
                    "finish_reason": "stop",
                    "message": {
                        "role": "assistant",
                        "content": json.dumps({"drafts": drafts}),
                    },
                }
            ]
        },
    )


def _mock_chat(monkeypatch, responses: list[_MockResponse]) -> list[dict]:
    calls: list[dict] = []

    class FakeChatClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            calls.append({"url": url, "headers": headers, "json": json})
            return responses.pop(0)

    monkeypatch.setattr("app.clients.sarvam_chat.httpx.AsyncClient", FakeChatClient)
    monkeypatch.setenv("SARVAM_API_KEY", "test-key")
    return calls


def _mock_tts(monkeypatch) -> list[dict]:
    calls: list[dict] = []

    class FakeTTSClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            calls.append({"url": url, "headers": headers, "json": json})
            return _MockResponse(200, {"audios": ["UklGRfakewav=="]})

    reset_tts_cache()
    monkeypatch.setattr("app.clients.sarvam_tts.httpx.AsyncClient", FakeTTSClient)
    monkeypatch.setenv("SARVAM_API_KEY", "test-key")
    return calls


def test_language_literal_accepted_everywhere_and_unknown_rejected():
    for lang in ALL_LANGUAGES:
        ProfileUpdateRequest(language=lang, tone="natural")
    with pytest.raises(ValidationError):
        ProfileUpdateRequest(language="telugu", tone="natural")

    client = TestClient(app)
    resp = client.post("/api/voice/speak", json={"key": "drafts_ready", "language": "telugu"})
    assert resp.status_code == 400


def test_supabase_schema_language_constraint_includes_all_five():
    sql = (Path(__file__).resolve().parents[2] / "supabase" / "schema.sql").read_text()
    m = re.search(r"language text not null default 'english' check \(language in \(([^)]+)\)\)", sql)
    assert m is not None
    listed = [part.strip().strip("'") for part in m.group(1).split(",")]
    assert set(listed) == set(ALL_LANGUAGES)


@pytest.mark.parametrize("lang", NEW_LANGUAGES)
def test_word_regex_keeps_indic_words_whole(lang):
    sample = SAMPLES[lang]
    assert _WORD_RE.findall(sample["transcript"]) == sample["expected_words"]


@pytest.mark.parametrize("lang", NEW_LANGUAGES)
def test_thin_evidence_word_count_and_sentence_cleanup_work_in_script(lang):
    sample = SAMPLES[lang]
    from app.schemas import GenerateRequest, RawCompletion

    req = GenerateRequest(
        evidence=[{"id": "ev_1", "type": "transcript", "text": sample["thin"]}],
        platforms=["linkedin"],
        language=lang,
        tone="natural",
    )
    # Model omitted questions; 5-word thin input must trigger default questions.
    raw = RawCompletion(
        drafts=[{
            "platform": "linkedin",
            "sentences": [{"text": f"{sample['done']} ev_1", "evidence_ids": ["ev_1"]}],
            "missing_information": [],
            "hashtags": [],
        }]
    )
    result = build_drafts(raw, req)
    draft = result.drafts[0]
    assert len(draft.missing_information) == 3
    assert draft.sentences[0].supported is True
    # Bare evidence ID stripped cleanly without leaving double spaces/punctuation.
    assert "ev_1" not in draft.sentences[0].text
    assert "  " not in draft.sentences[0].text
    assert draft.sentences[0].text == sample["done"]


@pytest.mark.parametrize("lang", NEW_LANGUAGES)
def test_generate_native_script_grounding_and_hashtags(lang, monkeypatch):
    sample = SAMPLES[lang]
    evidence = [
        {"id": "ev_1", "type": "transcript", "text": sample["transcript"]},
        {
            "id": "gh_1",
            "type": "github_commit",
            "text": f"Commit a1b2c3d in example-org/makermemo: Fix login flow ({sample['done']})",
        },
    ]
    plan_sentence = f"{sample['plan']}"
    llm_drafts = [
        {
            "platform": "linkedin",
            "sentences": [
                {"text": sample["done"], "evidence_ids": ["ev_1"]},
                {"text": sample["done_with_count"], "evidence_ids": ["ev_1"]},
                # Future plan citing ONLY a commit -> unsupported_future_plan.
                {"text": plan_sentence, "evidence_ids": ["gh_1"]},
                # Future plan citing the transcript -> allowed.
                {"text": plan_sentence, "evidence_ids": ["ev_1"]},
                # Commit hash -> commit_metadata.
                {"text": f"a1b2c3d {sample['done']}", "evidence_ids": ["gh_1"]},
                # Repo path -> commit_metadata.
                {"text": f"example-org/makermemo {sample['done']}", "evidence_ids": ["gh_1"]},
                # English 'commit' wording -> commit_metadata.
                {"text": f"commit {sample['done']}", "evidence_ids": ["gh_1"]},
                # Number absent from cited evidence -> unsupported_number.
                {"text": "99 " + sample["done"], "evidence_ids": ["ev_1"]},
            ],
            "missing_information": ["என்ன மாற்றம்?" if lang == "tamil" else ("ಯಾವ ಬದಲಾವಣೆ?" if lang == "kannada" else "ഏത് മാറ്റം?")],
            "hashtags": ["#MakerMemo", "#BuildInPublic", "#UnrelatedInventedTag"],
        },
        {
            "platform": "x",
            "sentences": [{"text": sample["done"], "evidence_ids": ["ev_1"]}],
            "missing_information": [],
            "hashtags": ["#MakerMemo"],
        },
    ]
    calls = _mock_chat(monkeypatch, [_chat_completion(llm_drafts)])

    client = TestClient(app)
    resp = client.post(
        "/api/content/generate",
        json={
            "evidence": evidence,
            "platforms": ["linkedin", "x"],
            "language": lang,
            "tone": "natural",
            "project_name": "MakerMemo",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    linkedin = next(d for d in data["drafts"] if d["platform"] == "linkedin")

    assert linkedin["sentences"][0]["supported"] is True
    assert linkedin["sentences"][1]["supported"] is True
    assert linkedin["sentences"][2]["supported"] is False
    assert linkedin["sentences"][2]["reason"] == "unsupported_future_plan"
    assert linkedin["sentences"][3]["supported"] is True  # transcript states the plan
    assert linkedin["sentences"][4]["reason"] == "commit_metadata"
    assert linkedin["sentences"][5]["reason"] == "commit_metadata"
    assert linkedin["sentences"][6]["reason"] == "commit_metadata"
    assert linkedin["sentences"][7]["reason"].startswith("unsupported_number")

    # Assembled content contains only supported native-script prose + filtered hashtags.
    assert linkedin["hashtags"] == ["#MakerMemo", "#BuildInPublic"]
    assert linkedin["content"].endswith("#MakerMemo #BuildInPublic")
    assert "a1b2c3d" not in linkedin["content"]
    assert "example-org/makermemo" not in linkedin["content"]
    assert sample["done"] in linkedin["content"]

    # Prompt sent to Sarvam 105B carries native-script, English tech-name, 0-9 and grounding rules.
    assert len(calls) == 1
    body = calls[0]["json"]
    assert body["model"] == "sarvam-105b"
    system_msg = body["messages"][0]["content"]
    user_msg = body["messages"][1]["content"]
    assert f"Language (REQUIRED for every sentence): {lang}" in user_msg
    assert sample["script_label"] in user_msg
    assert "native script" in system_msg
    assert "product and technology names in English" in system_msg
    assert "digits 0-9 only" in system_msg
    assert "Only the user's transcript may support future" in system_msg
    assert "Keep product and technology names in English" in user_msg


@pytest.mark.parametrize("lang", NEW_LANGUAGES)
def test_voice_edit_rewrite_native_script_and_grounding(lang, monkeypatch):
    sample = SAMPLES[lang]
    evidence = [{"id": "ev_1", "type": "transcript", "text": sample["transcript"]}]
    rewritten_draft = {
        "platform": "linkedin",
        "sentences": [{"text": sample["rewritten"], "evidence_ids": ["ev_1"]}],
        "missing_information": [],
        "hashtags": ["#MakerMemo", "#BuildInPublic"],
    }
    calls = _mock_chat(monkeypatch, [_chat_completion([rewritten_draft])])

    client = TestClient(app)
    resp = client.post(
        "/api/content/rewrite",
        json={
            "platform": "linkedin",
            "content": sample["done"],
            "instruction": "make it shorter",
            "evidence": evidence,
            "language": lang,
            "tone": "natural",
            "project_name": "MakerMemo",
            "hashtags": ["#MakerMemo", "#BuildInPublic"],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["draft"] is not None
    draft = body["draft"]
    assert draft["content"].startswith(sample["rewritten"])
    assert draft["hashtags"] == ["#MakerMemo", "#BuildInPublic"]
    assert draft["sentences"][0]["supported"] is True

    assert len(calls) == 1
    user_msg = calls[0]["json"]["messages"][1]["content"]
    assert f"Language (REQUIRED for every sentence): {lang}" in user_msg
    assert sample["script_label"] in user_msg
    assert "Keep product and technology names in English" in user_msg
    assert "use ASCII digits 0-9 only" in user_msg


@pytest.mark.parametrize("lang", NEW_LANGUAGES)
def test_spoken_replies_all_four_presets_native_script_under_limit_and_speakers(lang, monkeypatch):
    calls = _mock_tts(monkeypatch)
    client = TestClient(app)
    sample = SAMPLES[lang]
    keys = ("drafts_ready", "drafts_ready_missing_info", "edit_applied", "edit_refused")

    for key in keys:
        resp = client.post("/api/voice/speak", json={"key": key, "language": lang})
        assert resp.status_code == 200
        payload = resp.json()
        message = payload["message"]
        assert message == SPEAK_MESSAGES[(key, lang)]
        assert len(message) < 120
        assert re.search(sample["script_re"], message)
        assert not re.search(r"[A-Za-z]", message), f"Expected pure native script: {message}"
        assert payload["audio"] == "UklGRfakewav=="
        assert payload["content_type"] == "audio/wav"

    # One call per preset key, each using the configured language_code, speaker and bulbul:v4-flash.
    assert len(calls) == len(keys)
    for call in calls:
        assert call["json"]["language_code"] == sample["language_code"]
        assert call["json"]["speaker"] == sample["speaker"]
        assert call["json"]["model"] == "bulbul:v4-flash"


@pytest.mark.parametrize("lang", NEW_LANGUAGES)
def test_spoken_reply_speakers_are_env_configurable(lang, monkeypatch):
    calls = _mock_tts(monkeypatch)
    custom = f"custom_{lang}_speaker"
    monkeypatch.setenv(SAMPLES[lang]["speaker_env"], custom)
    client = TestClient(app)

    resp = client.post("/api/voice/speak", json={"key": "drafts_ready", "language": lang})
    assert resp.status_code == 200
    assert calls[-1]["json"]["speaker"] == custom


@pytest.mark.parametrize("lang", NEW_LANGUAGES)
def test_speech_to_text_keeps_saaras_v4_and_translit_mode(lang, monkeypatch):
    sample = SAMPLES[lang]
    captured: list[dict] = []

    class FakeSTTClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, data=None, files=None):
            captured.append({"url": url, "headers": headers, "data": data, "files": files})
            return _MockResponse(200, {"transcript": sample["transcript"]})

    monkeypatch.setattr("app.clients.sarvam.httpx.AsyncClient", FakeSTTClient)
    monkeypatch.setenv("SARVAM_API_KEY", "test-key")
    monkeypatch.delenv("SARVAM_STT_MODE", raising=False)

    client = TestClient(app)
    resp = client.post(
        "/api/voice/transcribe",
        files={"file": ("note.wav", b"fake-audio", "audio/wav")},
    )
    assert resp.status_code == 200
    assert resp.json() == {"transcript": sample["transcript"]}
    assert len(captured) == 1
    assert captured[0]["data"]["model"] == "saaras:v4"
    assert captured[0]["data"]["mode"] == "translit"
