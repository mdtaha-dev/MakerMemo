from app.schemas import EvidenceItem, GenerateRequest, RawCompletion, RawDraft, RawSentence
from app.services.drafts import build_drafts, filter_hashtags


def test_filter_hashtags_drops_invented_and_emoji_tags():
    evidence = {"ev_1": "Built a FastAPI endpoint for MakerMemo today."}
    linkedin_tags = filter_hashtags(
        candidates=[
            "#FastAPI",
            "#MakerMemo",
            "#BuildInPublic",
            "#AIRevolution",  # invented
            "#FastAPI🚀",     # emoji
            "#Python",        # not in evidence
            "#fastapi",       # duplicate
            "#Endpoint",
            "#ExtraTag",      # invented
        ],
        platform="linkedin",
        evidence_texts=evidence,
        project_name="MakerMemo",
    )
    assert linkedin_tags == ["#FastAPI", "#MakerMemo", "#BuildInPublic", "#Endpoint"]

    x_tags = filter_hashtags(
        candidates=["#FastAPI", "#MakerMemo", "#BuildInPublic"],
        platform="x",
        evidence_texts=evidence,
        project_name="MakerMemo",
    )
    assert x_tags == ["#FastAPI", "#MakerMemo"]


def test_hashtags_append_to_content_not_sentences_and_count_toward_x_limit():
    suffix = "\n\n#FastAPI #BuildInPublic"
    prefix = "I fixed a bug in FastAPI today. " * 7
    exact_280 = prefix + "x" * (280 - len(suffix) - len(prefix))
    over_281 = exact_280 + "x"

    for text, expected_len, expected_over in (
        (exact_280, 280, False),
        (over_281, 281, True),
    ):
        req = GenerateRequest(
            evidence=[EvidenceItem(id="ev_1", type="transcript", text=text)],
            platforms=["x"],
            language="english",
            tone="natural",
            project_name="MakerMemo",
        )
        raw = RawCompletion(
            drafts=[
                RawDraft(
                    platform="x",
                    sentences=[RawSentence(text=text, evidence_ids=["ev_1"])],
                    missing_information=[],
                    hashtags=["#FastAPI", "#BuildInPublic", "#InventedTag"],
                )
            ]
        )
        draft = build_drafts(raw, req).drafts[0]
        assert draft.hashtags == ["#FastAPI", "#BuildInPublic"]
        assert all("#" not in s.text for s in draft.sentences)
        assert draft.content.endswith(suffix)
        assert len(draft.content) == expected_len
        assert draft.over_limit is expected_over


def test_thin_evidence_adds_up_to_three_follow_up_questions():
    req = GenerateRequest(
        evidence=[EvidenceItem(id="ev_1", type="transcript", text="Fixed a small bug today.")],
        platforms=["linkedin"],
        language="english",
        tone="natural",
    )
    raw = RawCompletion(
        drafts=[
            RawDraft(
                platform="linkedin",
                sentences=[RawSentence(text="I fixed a small bug today.", evidence_ids=["ev_1"])],
                missing_information=[],
                hashtags=["#BuildInPublic"],
            )
        ]
    )
    draft = build_drafts(raw, req).drafts[0]
    assert 1 <= len(draft.missing_information) <= 3
    assert all(q.endswith("?") for q in draft.missing_information)


def test_rich_evidence_uses_short_paragraphs_on_linkedin():
    req = GenerateRequest(
        evidence=[
            EvidenceItem(id="ev_1", type="transcript", text="Today I added caching for MakerMemo audio replies using FastAPI."),
            EvidenceItem(id="ev_2", type="github_commit", text="Commit abc1234 in mdtaha-dev/MakerMemo: Add TTS cache"),
        ],
        platforms=["linkedin"],
        language="english",
        tone="natural",
        project_name="MakerMemo",
    )
    raw = RawCompletion(
        drafts=[
            RawDraft(
                platform="linkedin",
                sentences=[
                    RawSentence(text="I shipped faster spoken replies today.", evidence_ids=["ev_1"]),
                    RawSentence(text="I added caching for audio replies using FastAPI.", evidence_ids=["ev_1"]),
                    RawSentence(text="I also added a TTS cache to avoid repeated requests.", evidence_ids=["ev_2"]),
                ],
                missing_information=[],
                hashtags=["#MakerMemo", "#FastAPI", "#BuildInPublic", "#FakeTag"],
            )
        ]
    )
    draft = build_drafts(raw, req).drafts[0]
    assert "\n\n" in draft.content
    assert "#FakeTag" not in draft.hashtags
    assert draft.hashtags == ["#MakerMemo", "#FastAPI", "#BuildInPublic"]


def test_rewrite_fallback_preserves_valid_hashtags():
    req = GenerateRequest(
        evidence=[EvidenceItem(id="ev_1", type="transcript", text="Shipped FastAPI caching today.")],
        platforms=["linkedin"],
        language="english",
        tone="natural",
        project_name="MakerMemo",
    )
    raw = RawCompletion(
        drafts=[
            RawDraft(
                platform="linkedin",
                sentences=[RawSentence(text="I shipped FastAPI caching today.", evidence_ids=["ev_1"])],
                missing_information=[],
                hashtags=[],
            )
        ]
    )
    draft = build_drafts(
        raw,
        req,
        fallback_hashtags=["#MakerMemo", "#FastAPI", "#BuildInPublic", "#Invented"],
    ).drafts[0]
    assert draft.hashtags == ["#MakerMemo", "#FastAPI", "#BuildInPublic"]
    assert draft.content.endswith("\n\n#MakerMemo #FastAPI #BuildInPublic")


def test_commit_hashes_wording_and_owner_repo_paths_are_rejected():
    req = GenerateRequest(
        evidence=[
            EvidenceItem(
                id="ev_1",
                type="github_commit",
                text="Commit abc1234 in mdtaha-dev/MakerMemo: Add TTS cache",
            )
        ],
        platforms=["linkedin"],
        language="english",
        tone="natural",
        project_name="MakerMemo",
    )
    raw = RawCompletion(
        drafts=[
            RawDraft(
                platform="linkedin",
                sentences=[
                    RawSentence(text="I added a TTS cache today.", evidence_ids=["ev_1"]),
                    RawSentence(text="See abc1234 for the change.", evidence_ids=["ev_1"]),
                    RawSentence(text="I pushed a new commit for caching.", evidence_ids=["ev_1"]),
                    RawSentence(text="I updated mdtaha-dev/MakerMemo today.", evidence_ids=["ev_1"]),
                    RawSentence(text="I also updated acme/my-service.", evidence_ids=["ev_1"]),
                ],
                missing_information=[],
                hashtags=["#MakerMemo", "#BuildInPublic"],
            )
        ]
    )
    draft = build_drafts(raw, req).drafts[0]
    assert draft.content == "I added a TTS cache today.\n\n#MakerMemo #BuildInPublic"
    assert [s.supported for s in draft.sentences] == [True, False, False, False, False]
    assert all(s.reason == "commit_metadata" for s in draft.sentences[1:])


def test_commit_and_readme_cannot_support_future_or_next_plans():
    req = GenerateRequest(
        evidence=[
            EvidenceItem(
                id="ev_1",
                type="transcript",
                text="Today I finished Bulbul spoken replies and plan to test mobile next.",
            ),
            EvidenceItem(
                id="ev_2",
                type="github_commit",
                text="Commit 8f9b81a in mdtaha-dev/MakerMemo: Merge Bulbul and UI polish",
            ),
            EvidenceItem(
                id="ev_3",
                type="github_readme",
                text="README excerpt for mdtaha-dev/MakerMemo: Voice updates to LinkedIn and X drafts.",
            ),
        ],
        platforms=["linkedin"],
        language="english",
        tone="natural",
        project_name="MakerMemo",
    )
    raw = RawCompletion(
        drafts=[
            RawDraft(
                platform="linkedin",
                sentences=[
                    # Commit turned into a plan -> MUST be rejected.
                    RawSentence(
                        text="I plan to merge Bulbul and the UI polish next.",
                        evidence_ids=["ev_2"],
                    ),
                    # README turned into a future claim -> MUST be rejected.
                    RawSentence(
                        text="Next I will add mobile support.",
                        evidence_ids=["ev_3"],
                    ),
                    # Completed work from commit -> MUST be supported.
                    RawSentence(
                        text="I merged Bulbul and the UI polish today.",
                        evidence_ids=["ev_2"],
                    ),
                    # Future plan backed by transcript -> MUST be supported.
                    RawSentence(
                        text="I plan to test mobile next.",
                        evidence_ids=["ev_1"],
                    ),
                ],
                missing_information=[],
                hashtags=["#MakerMemo", "#Bulbul", "#BuildInPublic"],
            )
        ]
    )
    draft = build_drafts(raw, req).drafts[0]
    assert [s.supported for s in draft.sentences] == [False, False, True, True]
    assert draft.sentences[0].reason == "unsupported_future_plan"
    assert draft.sentences[1].reason == "unsupported_future_plan"
    assert "I plan to merge Bulbul" not in draft.content
    assert "I merged Bulbul and the UI polish today." in draft.content
    assert "I plan to test mobile next." in draft.content


def test_merge_commits_are_skipped_in_prompt_when_other_commits_exist():
    from app.prompts import build_messages

    req = GenerateRequest(
        evidence=[
            EvidenceItem(id="ev_1", type="transcript", text="Worked on Bulbul today."),
            EvidenceItem(
                id="ev_2",
                type="github_commit",
                text="Commit 1111111 in mdtaha-dev/MakerMemo: Merge Bulbul and UI polish",
            ),
            EvidenceItem(
                id="ev_3",
                type="github_commit",
                text="Commit 2222222 in mdtaha-dev/MakerMemo: Add Bulbul TTS cache",
            ),
        ],
        platforms=["linkedin"],
        language="english",
        tone="natural",
    )
    messages = build_messages(req)
    user_content = messages[1]["content"]
    assert "Add Bulbul TTS cache" in user_content
    assert "Merge Bulbul and UI polish" not in user_content
