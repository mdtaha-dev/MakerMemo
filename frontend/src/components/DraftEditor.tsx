import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import AiryShell from './AiryShell'
import ProofPanel from './ProofPanel'
import SpokenReplyBar from './SpokenReplyBar'
import VoiceRecorder from './VoiceRecorder'
import { playSound, unlockSound } from '../lib/sound'
import type { SpokenReplyState } from '../lib/spokenReply'
import type { CheckIn, Draft, Language, Platform, Receipt, SpeakKey } from '../types'

const X_MAX_CHARS = 280

type Props = {
  checkIn: CheckIn
  drafts: Draft[]
  receipts: Receipt[]
  message: string | null
  onNewCheckIn: () => void
  onDraftChange?: (draft: Draft, opts?: { revision?: boolean }) => void
  topRight?: import('react').ReactNode
  saveNotice?: string | null
  saveError?: string | null
  onRetrySave?: () => void
  spokenReply?: SpokenReplyState | null
  spokenEnabled?: boolean
  onToggleSpoken?: (next: boolean) => void
  onPlaySpoken?: () => void
  onTriggerSpokenReply?: (key: SpeakKey, language: Language) => void
  projectName?: string | null
  onAnswerQuestions?: () => void
}

type ViewSegment = {
  key: string
  text: string
  supported: boolean
  proofNumbers: number[]
  reason: string | null
}

function baseSegments(draft: Draft, evidenceToNumber: Map<string, number>): ViewSegment[] {
  return draft.sentences.map((s, i) => {
    const proofNumbers = Array.from(
      new Set(s.evidence_ids.map((id) => evidenceToNumber.get(id)).filter((n): n is number => typeof n === 'number')),
    )
    const supported = s.supported && proofNumbers.length > 0
    return {
      key: `${draft.platform}-base-${i}`,
      text: s.text,
      supported,
      proofNumbers: supported ? proofNumbers : [],
      reason: s.reason,
    }
  })
}

function supportedText(draft: Draft): string {
  return draft.sentences.filter((s) => s.supported && s.evidence_ids.length > 0).map((s) => s.text).join(' ')
}

/**
 * Split edited plain text into ordered segments. Any exact unchanged supported
 * sentence keeps its proof marker; edited or newly typed text loses its marker.
 */
function segmentEditedText(
  text: string,
  originalSupported: Array<{ text: string; proofNumbers: number[] }>,
  platformKey: Platform,
): ViewSegment[] {
  const candidates = originalSupported
    .filter((s) => s.text.trim().length > 0)
    .map((s) => ({ text: s.text.trim(), proofNumbers: s.proofNumbers }))
    .sort((a, b) => b.text.length - a.text.length)

  const segments: ViewSegment[] = []
  let remaining = text
  let buffer = ''
  let index = 0

  const flushBuffer = () => {
    if (buffer.trim()) {
      segments.push({
        key: `${platformKey}-edited-${index++}`,
        text: buffer.trim(),
        supported: false,
        proofNumbers: [],
        reason: 'Edited or new sentence — no proof yet',
      })
    }
    buffer = ''
  }

  while (remaining.length > 0) {
    const trimmed = remaining.trimStart()
    const leading = remaining.length - trimmed.length
    const match = candidates.find((candidate) => trimmed.startsWith(candidate.text))
    if (match) {
      if (leading > 0) {
        buffer += remaining.slice(0, leading)
        remaining = trimmed
      }
      flushBuffer()
      segments.push({
        key: `${platformKey}-supported-${index++}`,
        text: match.text,
        supported: match.proofNumbers.length > 0,
        proofNumbers: match.proofNumbers,
        reason: null,
      })
      remaining = trimmed.slice(match.text.length)
    } else {
      buffer += remaining[0]
      remaining = remaining.slice(1)
    }
  }
  flushBuffer()
  return segments
}

export default function DraftEditor({
  checkIn,
  drafts,
  receipts,
  message,
  onNewCheckIn,
  onDraftChange,
  topRight,
  saveNotice,
  saveError,
  onRetrySave,
  spokenReply = null,
  spokenEnabled = true,
  onToggleSpoken,
  onPlaySpoken,
  onTriggerSpokenReply,
  projectName = null,
  onAnswerQuestions,
}: Props) {
  const [platform, setPlatform] = useState<Platform>('linkedin')
  const [editMode, setEditMode] = useState(false)
  const [plainText, setPlainText] = useState<Record<Platform, string>>(() =>
    Object.fromEntries(drafts.map((d) => [d.platform, supportedText(d)])) as Record<Platform, string>,
  )
  const [customSegments, setCustomSegments] = useState<Partial<Record<Platform, ViewSegment[]>>>({})
  const [selectedNumber, setSelectedNumber] = useState<number | null>(1)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [editInstruction, setEditInstruction] = useState('')
  const [rewriteLoading, setRewriteLoading] = useState(false)
  const [rewriteError, setRewriteError] = useState<string | null>(null)
  const [rewriteInfo, setRewriteInfo] = useState<string | null>(null)
  const [rewriteNotice, setRewriteNotice] = useState<string | null>(null)
  const [rewriteDetail, setRewriteDetail] = useState<string | null>(null)
  const [undoDrafts, setUndoDrafts] = useState<Partial<Record<Platform, Draft>>>({})
  const instructionRef = useRef<HTMLTextAreaElement | null>(null)

  const workspaceRef = useRef<HTMLElement | null>(null)
  const pathRef = useRef<SVGPathElement | null>(null)
  const startRef = useRef<SVGCircleElement | null>(null)
  const endRef = useRef<SVGCircleElement | null>(null)

  useEffect(() => {
    if (!sheetOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheetOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheetOpen])

  const draft = drafts.find((d) => d.platform === platform) ?? null
  const evidenceToNumber = useMemo(() => new Map(receipts.map((r) => [r.id, r.number])), [receipts])

  const viewSegments = useMemo<ViewSegment[]>(() => {
    if (!draft) return []
    if (customSegments[platform]) return customSegments[platform]!
    return baseSegments(draft, evidenceToNumber)
  }, [draft, customSegments, platform, evidenceToNumber])

  const bodyText = editMode
    ? (plainText[platform] ?? '')
    : viewSegments.filter((s) => s.supported).map((s) => s.text).join(' ')
  const draftHashtags = draft?.hashtags ?? []
  const hashtagsLine = draftHashtags.join(' ')
  const currentText =
    !editMode && bodyText && hashtagsLine
      ? `${bodyText}\n\n${hashtagsLine}`
      : bodyText
  const copyText =
    editMode && bodyText && hashtagsLine
      ? `${bodyText}\n\n${hashtagsLine}`
      : currentText
  const xTooLong = platform === 'x' && copyText.length > X_MAX_CHARS

  const missingInformation = useMemo(
    () => Array.from(new Set(drafts.flatMap((d) => d.missing_information))),
    [drafts],
  )
  const warnings = draft?.warnings ?? []

  const selectProof = (number: number) => {
    setSelectedNumber(number)
    if (window.innerWidth < 1024) setSheetOpen(true)
  }

  const startEditing = () => {
    setPlainText((prev) => ({ ...prev, [platform]: bodyText }))
    setEditMode(true)
  }

  const finishEditing = () => {
    if (!draft) return
    const edited = plainText[platform] ?? ''
    const supported = draft.sentences
      .filter((s) => s.supported && s.evidence_ids.length > 0)
      .map((s) => ({
        text: s.text,
        proofNumbers: Array.from(
          new Set(s.evidence_ids.map((id) => evidenceToNumber.get(id)).filter((n): n is number => typeof n === 'number')),
        ),
      }))
      .filter((s) => s.proofNumbers.length > 0)
    const segments = segmentEditedText(edited, supported, platform)
    setCustomSegments((prev) => ({
      ...prev,
      [platform]: segments,
    }))
    setEditMode(false)
    if (onDraftChange) {
      const joined = segments.map((s) => s.text).join(' ')
      const content =
        joined && draftHashtags.length ? `${joined}\n\n${draftHashtags.join(' ')}` : joined
      const sentences = segments.map((s) => ({
        text: s.text,
        evidence_ids: s.proofNumbers.length ? Array.from(evidenceToNumber.entries()).filter(([, n]) => s.proofNumbers.includes(n)).map(([id]) => id) : [],
        supported: s.supported && s.proofNumbers.length > 0,
        reason: s.supported ? null : (s.reason ?? 'Edited or new sentence — no proof yet'),
      }))
      const facts_used = sentences.filter((s) => s.supported).map((s) => s.text)
      onDraftChange({
        ...draft,
        content,
        sentences,
        facts_used,
        missing_information: draft.missing_information,
        hashtags: draftHashtags,
        warnings: content !== draft.content ? Array.from(new Set([...(draft.warnings || []), 'Draft was edited after generation.'])) : (draft.warnings || []),
        over_limit: draft.platform === 'x' ? content.length > X_MAX_CHARS : false,
      })
    }
  }

  const cancelEditing = () => {
    if (!draft) return
    setPlainText((prev) => ({ ...prev, [platform]: draft.content }))
    setCustomSegments((prev) => {
      const next = { ...prev }
      delete next[platform]
      return next
    })
    setEditMode(false)
  }

  const copyPost = async () => {
    if (!copyText.trim()) return
    unlockSound()
    try {
      await navigator.clipboard.writeText(copyText)
      setCopied(true)
      void playSound('copy')
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
      void playSound('error')
    }
  }

  const evidenceForRewrite = useMemo(() => {
    // Evidence IDs must match the ids used in draft sentence evidence_ids / receipts.
    return receipts.map((r) => {
      if (r.kind === 'github_commit') {
        return { id: r.id, type: 'github_commit' as const, text: `Commit ${r.shortSha} in ${r.repo}: ${r.message}` }
      }
      if (r.kind === 'github_readme') {
        return { id: r.id, type: 'github_readme' as const, text: `README excerpt for ${r.repo} (project context, not today's work): ${r.excerpt}` }
      }
      return { id: r.id, type: 'transcript' as const, text: r.transcript }
    })
  }, [receipts])

  const applyVoiceEdit = async () => {
    if (!draft) return
    const instruction = editInstruction.trim()
    if (!instruction) { setRewriteInfo(null); setRewriteError('Record or type an edit instruction first.'); return }
    setRewriteLoading(true)
    setRewriteError(null)
    setRewriteInfo(null)
    setRewriteNotice(null)
    setRewriteDetail(null)
    try {
      const res = await fetch('/api/content/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform,
          content: currentText,
          instruction,
          evidence: evidenceForRewrite,
          language: checkIn.language,
          tone: checkIn.tone,
          project_name: projectName,
          hashtags: draftHashtags,
        }),
      })
      const body = await res.json()
      if (!res.ok) {
        setRewriteError(body?.message ?? "Couldn't apply that edit. Your draft is unchanged.")
        void playSound('error')
        return
      }
      const nextDraft = body?.draft as Draft | null
      const msg = typeof body?.message === 'string' ? body.message : null
      if (!nextDraft || !nextDraft.content?.trim() || !nextDraft.sentences?.some((s: any) => s.supported)) {
        // A no-change response is not an error; keep any specific refusal reason from the server.
        setRewriteInfo(
          msg && msg !== 'No change made.'
            ? msg
            : "Nothing to change. Try a specific edit, like 'make it shorter' or 'more casual'.",
        )
        onTriggerSpokenReply?.('edit_refused', checkIn.language)
        return
      }
      setUndoDrafts((prev) => ({ ...prev, [platform]: draft }))
      setCustomSegments((prev) => {
        const next = { ...prev }
        delete next[platform]
        return next
      })
      const keptTags =
        nextDraft.hashtags && nextDraft.hashtags.length > 0
          ? nextDraft.hashtags
          : draftHashtags
      const mergedDraft: Draft = {
        ...nextDraft,
        hashtags: keptTags,
      }
      setPlainText((prev) => ({
        ...prev,
        [platform]: mergedDraft.sentences.filter((s) => s.supported).map((s) => s.text).join(' ') || mergedDraft.content,
      }))
      setEditMode(false)
      setRewriteNotice('Edit applied')
      setRewriteDetail(msg)
      onTriggerSpokenReply?.('edit_applied', checkIn.language)
      if (onDraftChange) {
        onDraftChange({ ...mergedDraft, id: draft.id, check_in_id: draft.check_in_id }, { revision: true })
      }
    } catch {
      setRewriteError("Couldn't apply that edit. Your draft is unchanged.")
      void playSound('error')
    } finally {
      setRewriteLoading(false)
    }
  }

  const undoEdit = () => {
    const previous = undoDrafts[platform]
    if (!previous) return
    setUndoDrafts((prev) => {
      const next = { ...prev }
      delete next[platform]
      return next
    })
    // Clearing overrides restores the previous sentences, highlight markers
    // and proof links from `previous` via baseSegments for this platform only.
    setCustomSegments((prev) => {
      const next = { ...prev }
      delete next[platform]
      return next
    })
    setPlainText((prev) => ({ ...prev, [platform]: supportedText(previous) }))
    setEditMode(false)
    setRewriteNotice('Previous draft restored.')
    setRewriteDetail(null)
    setRewriteError(null)
    setRewriteInfo(null)
    if (onDraftChange) onDraftChange(previous, { revision: true })
  }

  const renderSegment = (segment: ViewSegment) => {
    const primary = segment.proofNumbers[0] ?? null
    const active = primary !== null && selectedNumber === primary
    if (segment.supported && segment.proofNumbers.length > 0 && primary !== null) {
      return (
        <span
          key={segment.key}
          data-proof-mark={String(primary)}
          className={`marker-highlight sweep-in ${active ? 'is-active' : ''}`}
          onClick={() => selectProof(primary)}
        >
          {segment.text}
          {segment.proofNumbers.map((n) => (
            <button
              key={n}
              type="button"
              data-proof-ref={String(n)}
              className="proof-ref"
              aria-label={`View proof ${n}`}
              onClick={(e) => {
                e.stopPropagation()
                selectProof(n)
              }}
            >
              {n}
            </button>
          ))}
        </span>
      )
    }
    return (
      <span key={segment.key} className="flex flex-col gap-1">
        <span
          className="underline decoration-recording decoration-dotted decoration-2 underline-offset-4 text-pretty"
          title={segment.reason ?? undefined}
        >
          {segment.text}
        </span>
        <span className="font-label text-label-lg text-recording">No proof yet</span>
      </span>
    )
  }

  return (
    <AiryShell>
      <div className="max-w-4xl mx-auto flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <h1 className="font-geometric text-display-md-mobile sm:text-display-md text-on-surface">Drafts</h1>
            <div role="tablist" aria-label="Target platform" className="liquid-glass p-1.5 rounded-full inline-flex items-center gap-1">
              {(['linkedin', 'x'] as Platform[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="tab"
                  id={`tab-${p}`}
                  aria-selected={platform === p}
                  aria-controls={`panel-${p}`}
                  tabIndex={platform === p ? 0 : -1}
                  onClick={() => setPlatform(p)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                      e.preventDefault()
                      const next = p === 'linkedin' ? 'x' : 'linkedin'
                      setPlatform(next)
                      document.getElementById(`tab-${next}`)?.focus()
                    }
                  }}
                  className={`btn min-h-[44px] px-5 whitespace-nowrap focus-visible:ring-offset-0 ${platform === p ? 'glass-droplet' : 'btn-quiet text-[#172033]'}`}
                >
                  {p === 'linkedin' ? 'LinkedIn' : 'X'}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">{topRight}</div>
        </div>

        {(saveNotice || saveError) && (
          <div className="glass-pill px-5 py-3 rounded-full flex flex-wrap items-center gap-3 font-geometric text-body-md text-on-surface">
            <span className={saveError ? 'text-recording' : ''}>{saveError || saveNotice}</span>
            {saveError && onRetrySave && <button type="button" onClick={onRetrySave} className="btn btn-quiet px-3 text-primary underline underline-offset-4">Retry save</button>}
          </div>
        )}

        {onToggleSpoken && onPlaySpoken && (
          <SpokenReplyBar
            reply={spokenReply}
            enabled={spokenEnabled}
            onToggle={onToggleSpoken}
            onPlay={onPlaySpoken}
          />
        )}

        <section className="glass-surface sheet-enter rounded-3xl p-6 sm:p-8 flex flex-col gap-6" aria-label="Draft editor">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/70">
            <div className="flex flex-col">
              <span className="font-geometric text-title-sm text-on-surface">
                {platform === 'linkedin' ? 'LinkedIn post' : 'X post'}
              </span>
              <span className="font-geometric text-body-md text-muted">
                {platform === 'x' ? `${copyText.length}/${X_MAX_CHARS} characters` : 'Review each highlighted sentence'}
              </span>
            </div>
            {draft && (
              <div className="flex items-center gap-2">
                {editMode ? (
                  <>
                    <button type="button" onClick={cancelEditing} className="btn btn-secondary px-4">Cancel</button>
                    <button type="button" onClick={finishEditing} className="btn btn-primary px-4">Done editing</button>
                  </>
                ) : (
                  <button type="button" onClick={startEditing} className="btn btn-secondary px-4">
                    <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">edit</span>
                    Edit text
                  </button>
                )}
              </div>
            )}
          </div>

          <div role="tabpanel" id={`panel-${platform}`} aria-labelledby={`tab-${platform}`} tabIndex={0}>
            {!draft || (!currentText.trim() && viewSegments.length === 0) ? (
              <p role="alert" className="font-geometric text-body-lg text-recording">
                {message || "Couldn't create a supported draft. Try again or add detail"}
              </p>
            ) : editMode ? (
              <div className="flex flex-col gap-2">
                <label htmlFor={`editor-${platform}`} className="sr-only">
                  Edit {platform === 'linkedin' ? 'LinkedIn' : 'X'} post text
                </label>
                <textarea
                  id={`editor-${platform}`}
                  value={plainText[platform] ?? ''}
                  onChange={(e) => setPlainText((prev) => ({ ...prev, [platform]: e.target.value }))}
                  rows={platform === 'x' ? 6 : 10}
                  aria-label={`Edit ${platform === 'linkedin' ? 'LinkedIn' : 'X'} post text`}
                  placeholder="Edit your draft text"
                  className="form-field p-5 text-headline-md leading-relaxed resize-y"
                />
                <p className="font-geometric text-body-md text-muted">
                  Edited or new sentences will show “No proof yet” when you finish editing.
                </p>
              </div>
            ) : (
              <div key={`${platform}-${currentText}`} className="draft-reveal font-geometric text-headline-md text-on-surface font-medium leading-relaxed flex flex-col gap-5">
                {viewSegments.map(renderSegment)}
                {draftHashtags.length > 0 && (
                  <p className="font-geometric text-body-md text-primary/90 font-normal" aria-label="Hashtags">
                    {draftHashtags.join(' ')}
                  </p>
                )}
              </div>
            )}
          </div>

          {draft && draft.missing_information.length > 0 && (
            <div className="glass-soft rounded-2xl p-4 flex flex-col gap-2" aria-label="Follow-up questions">
              <p className="font-geometric text-label-lg text-on-surface">Want a fuller draft? Add more detail:</p>
              <ul className="list-disc pl-5 font-geometric text-body-md text-on-surface flex flex-col gap-1">
                {draft.missing_information.slice(0, 3).map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="font-geometric text-body-md text-muted">
                  Answer by recording again — your answers become new evidence.
                </p>
                {onAnswerQuestions && (
                  <button type="button" onClick={onAnswerQuestions} className="btn btn-secondary min-h-[36px] h-9 px-3.5 text-label-sm">
                    Record follow-up
                  </button>
                )}
              </div>
            </div>
          )}

          {(xTooLong || warnings.length > 0) && (
            <div role="alert" className="flex flex-col gap-1 p-4 rounded-2xl bg-recording-tint border border-recording/20 font-geometric text-body-md text-on-surface">
              {xTooLong && <p>X draft is over {X_MAX_CHARS} characters.</p>}
              {warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <p className="font-geometric text-body-md text-muted">AI-generated. Check before posting.</p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="btn btn-secondary px-5"
              >
                <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">receipt_long</span>
                Proof receipts
              </button>
              <button
                type="button"
                onClick={copyPost}
                disabled={!copyText.trim()}
                className="btn btn-primary px-6"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{copied ? 'check' : 'content_copy'}</span>
                <span key={copied ? 'copied' : 'copy'} className={copied ? 'copied-pop' : ''}>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={onNewCheckIn}
                className="btn btn-secondary px-5"
              >
                New check-in
              </button>
            </div>
          </div>
        </section>

        <section className="glass-surface sheet-enter rounded-3xl p-6 sm:p-8 flex flex-col gap-4" aria-label="Voice edit">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">mic</span>
              <h2 className="font-geometric text-title-sm text-on-surface">Edit by voice</h2>
            </div>
            <p className="font-geometric text-body-md text-muted">Wording only. Facts must come from your receipts.</p>
          </div>
          <VoiceRecorder
            onTranscribed={(text) => setEditInstruction(text)}
            onAudioReady={() => {}}
            onTypeInstead={() => instructionRef.current?.focus()}
            transcriptFocusRef={instructionRef}
            recordLabel="Record edit"
          />
          <label htmlFor="edit-instruction" className="sr-only">Edit instruction</label>
          <textarea
            id="edit-instruction"
            ref={instructionRef}
            value={editInstruction}
            onChange={(e) => setEditInstruction(e.target.value)}
            rows={2}
            placeholder="Example: make it shorter, or make it more professional"
            className="form-field"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={applyVoiceEdit}
              disabled={rewriteLoading || !editInstruction.trim() || !draft}
              className="btn btn-primary px-5"
            >
              {rewriteLoading ? 'Applying...' : 'Apply edit'}
            </button>
            {undoDrafts[platform] && (
              <button type="button" onClick={undoEdit} className="btn btn-secondary px-4">Undo</button>
            )}
            {rewriteNotice && <span className="font-geometric text-body-md text-muted">{rewriteNotice}</span>}
            {rewriteDetail && <span className="font-geometric text-body-md text-muted">{rewriteDetail}</span>}
            {rewriteInfo && <span className="font-geometric text-body-md text-muted">{rewriteInfo}</span>}
            {rewriteError && <span role="alert" className="font-geometric text-body-md text-recording">{rewriteError}</span>}
          </div>
        </section>

        <section className="flex flex-col gap-3" aria-label="Proof receipts">
          <div className="flex items-center justify-end gap-3 px-1 lg:hidden">
            <button type="button" onClick={() => setSheetOpen(true)} className="btn btn-secondary px-4 text-label-sm">
              {receipts.length} {receipts.length === 1 ? 'receipt' : 'receipts'} · Open
            </button>
          </div>
          <div className="hidden lg:block glass-surface rounded-3xl p-6 sm:p-8">
            <ProofPanel
              receipts={receipts}
              selectedNumber={selectedNumber}
              onSelect={setSelectedNumber}
              missingInformation={missingInformation}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:hidden gap-3">
            {receipts.map((r) => (
              <button key={r.id} type="button" onClick={() => { selectProof(r.number) }} className="glass-receipt rounded-3xl p-5 text-left flex flex-col gap-2">
                <span className="font-geometric text-label-lg text-on-surface">#{r.number} · {r.label}</span>
                <span className="font-geometric text-body-md text-muted line-clamp-3">
                  {r.kind === 'transcript' ? r.transcript : r.kind === 'github_commit' ? r.message : r.excerpt}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Proof bottom sheet: rendered outside the animated screen wrapper so it covers the viewport above the dock */}
      {sheetOpen && createPortal(
        <div className="fixed inset-0 z-40 bg-on-background/30 flex flex-col justify-end">
          <button type="button" aria-label="Close sheet" onClick={() => setSheetOpen(false)} className="flex-1 w-full cursor-default" />
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Proof bottom sheet"
            className="glass-surface sheet-enter rounded-t-3xl px-5 sm:px-8 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))] max-h-[80vh] overflow-y-auto flex flex-col gap-5"
          >
            <div className="w-10 h-1 rounded-full bg-on-background/20 mx-auto" aria-hidden="true" />
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setSheetOpen(false)} aria-label="Close sheet" className="btn btn-secondary w-11 h-11 p-0">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
              </button>
            </div>
            <ProofPanel
              receipts={receipts}
              selectedNumber={selectedNumber}
              onSelect={setSelectedNumber}
              missingInformation={missingInformation}
              compact
            />
          </section>
        </div>,
        document.body,
      )}
    </AiryShell>
  )
}
