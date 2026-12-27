import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Header from './Header'
import ProofPanel from './ProofPanel'
import VoiceRecorder from './VoiceRecorder'
import type { CheckIn, Draft, Platform, Receipt } from '../types'

const X_MAX_CHARS = 280

type Props = {
  checkIn: CheckIn
  drafts: Draft[]
  receipts: Receipt[]
  message: string | null
  onNewCheckIn: () => void
  onDraftChange?: (draft: Draft, opts?: { revision?: boolean }) => void
  topRight?: import('react').ReactNode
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

export default function DraftEditor({ checkIn, drafts, receipts, message, onNewCheckIn, onDraftChange, topRight }: Props) {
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

  const currentText = editMode
    ? (plainText[platform] ?? '')
    : viewSegments.filter((s) => s.supported).map((s) => s.text).join(' ')
  const copyText = currentText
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
    setPlainText((prev) => ({ ...prev, [platform]: currentText }))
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
      const content = segments.map((s) => s.text).join(' ')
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
    try {
      await navigator.clipboard.writeText(copyText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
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
    if (!instruction) { setRewriteError('Record or type an edit instruction first.'); return }
    setRewriteLoading(true)
    setRewriteError(null)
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
        }),
      })
      const body = await res.json()
      if (!res.ok) {
        setRewriteError(body?.message ?? "Couldn't apply that edit. Your draft is unchanged.")
        return
      }
      const nextDraft = body?.draft as Draft | null
      const msg = typeof body?.message === 'string' ? body.message : null
      if (!nextDraft || !nextDraft.content?.trim() || !nextDraft.sentences?.some((s: any) => s.supported)) {
        setRewriteError(msg ?? "Couldn't apply that edit. Your draft is unchanged.")
        return
      }
      setUndoDrafts((prev) => ({ ...prev, [platform]: draft }))
      setCustomSegments((prev) => {
        const next = { ...prev }
        delete next[platform]
        return next
      })
      setPlainText((prev) => ({ ...prev, [platform]: nextDraft.content }))
      setEditMode(false)
      setRewriteNotice('Edit applied')
      setRewriteDetail(msg)
      if (onDraftChange) {
        onDraftChange({ ...nextDraft, id: draft.id, check_in_id: draft.check_in_id }, { revision: true })
      }
    } catch {
      setRewriteError("Couldn't apply that edit. Your draft is unchanged.")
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
    if (onDraftChange) onDraftChange(previous, { revision: true })
  }

  const drawConnector = useCallback(() => {
    const main = workspaceRef.current
    const path = pathRef.current
    const start = startRef.current
    const end = endRef.current
    const clear = () => {
      path?.setAttribute('d', '')
      if (start) start.setAttribute('r', '0')
      if (end) end.setAttribute('r', '0')
    }
    if (!main || !path || !start || !end || window.innerWidth < 1024 || editMode || !selectedNumber) {
      clear()
      return
    }
    const mark = main.querySelector<HTMLElement>(`[data-proof-mark="${selectedNumber}"]`)
    const card = main.querySelector<HTMLElement>(`[data-proof-card="${selectedNumber}"] > div`)
    if (!mark || !card) {
      clear()
      return
    }

    const mainRect = main.getBoundingClientRect()
    const markRect = mark.getBoundingClientRect()
    const cardRect = card.getBoundingClientRect()

    const x1 = markRect.right - mainRect.left + 6
    const y1 = markRect.top + markRect.height / 2 - mainRect.top
    const x2 = cardRect.left - mainRect.left
    const y2 = cardRect.top + 28 - mainRect.top
    const midX = x1 + (x2 - x1) * 0.48

    path.setAttribute('d', `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`)
    start.setAttribute('cx', String(x1))
    start.setAttribute('cy', String(y1))
    start.setAttribute('r', '4')
    end.setAttribute('cx', String(x2))
    end.setAttribute('cy', String(y2))
    end.setAttribute('r', '4')
  }, [editMode, selectedNumber, platform, viewSegments, drafts, sheetOpen])

  useEffect(() => {
    drawConnector()
    const onResize = () => drawConnector()
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', drawConnector, true)
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null
    if (observer && workspaceRef.current) observer.observe(workspaceRef.current)
    void document.fonts?.ready.then(drawConnector)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', drawConnector, true)
      observer?.disconnect()
    }
  }, [drawConnector])

  const renderSegment = (segment: ViewSegment) => {
    const primary = segment.proofNumbers[0] ?? null
    const active = primary !== null && selectedNumber === primary
    if (segment.supported && segment.proofNumbers.length > 0 && primary !== null) {
      return (
        <span
          key={segment.key}
          data-proof-mark={String(primary)}
          className={`marker-highlight ${active ? 'is-active' : ''}`}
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
    <div className="min-h-screen flex flex-col">
      <Header
        section="Draft editor"
        right={
          <div className="flex items-center gap-3">
          {topRight}
          <div role="tablist" aria-label="Target platform" className="inline-flex items-center gap-1 p-1 bg-background border border-border rounded">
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
                className={`px-3 sm:px-4 py-1 rounded font-label text-label-sm sm:text-label-lg border transition-colors duration-100 ${
                  platform === p
                    ? 'bg-surface text-on-surface border-border'
                    : 'text-muted border-transparent hover:text-on-surface'
                }`}
              >
                {p === 'linkedin' ? 'LinkedIn' : 'X'}
              </button>
            ))}
          </div>
          </div>
        }
      />

      <main
        ref={workspaceRef}
        className="relative flex-1 w-full grid grid-cols-1 lg:grid-cols-[3fr_2fr] items-stretch"
      >
        {/* Curved connector line (desktop only) */}
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full z-30 hidden lg:block"
          aria-hidden="true"
        >
          <path
            ref={pathRef}
            d=""
            fill="none"
            stroke="#2438B8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle ref={startRef} cx="0" cy="0" r="0" fill="#2438B8" />
          <circle ref={endRef} cx="0" cy="0" r="0" fill="#2438B8" />
        </svg>

        <section className="bg-background px-4 sm:px-8 py-5 sm:py-8 flex flex-col gap-4" aria-label="Draft editor">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h1 className="font-display text-display-md-mobile sm:text-display-md text-on-background text-balance">
                Your draft
              </h1>
              <p className="font-body text-body-lg text-muted">
                Click any highlighted phrase or receipt to trace what backs up your post.
              </p>
            </div>
            <button
              type="button"
              onClick={onNewCheckIn}
              className="font-label text-label-lg text-primary underline underline-offset-4 hover:opacity-80"
            >
              New check-in
            </button>
          </div>

          <section className="flex-1 bg-surface border border-border rounded p-4 sm:p-7 flex flex-col justify-between gap-5" aria-label="Draft text">
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-border">
                <div className="flex flex-col">
                  <span className="font-title text-title-sm text-on-surface">
                    {platform === 'linkedin' ? 'LinkedIn post' : 'X post'}
                  </span>
                  <span className="font-body text-body-md text-muted">
                    {platform === 'x' ? `${copyText.length}/${X_MAX_CHARS} characters` : 'Review each highlighted sentence'}
                  </span>
                </div>
                {draft && (
                  <div className="flex items-center gap-2">
                    {editMode ? (
                      <>
                        <button
                          type="button"
                          onClick={cancelEditing}
                          className="px-3 py-1.5 rounded bg-surface text-on-surface border border-border font-label text-label-lg hover:bg-background"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={finishEditing}
                          className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-lg hover:opacity-95"
                        >
                          Done editing
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={startEditing}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface text-on-surface border border-border font-label text-label-lg hover:bg-background"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">edit</span>
                        Edit text
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div
                role="tabpanel"
                id={`panel-${platform}`}
                aria-labelledby={`tab-${platform}`}
                tabIndex={0}
              >
                {!draft || (!currentText.trim() && viewSegments.length === 0) ? (
                  <p role="alert" className="font-body text-body-lg text-recording">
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
                      className="w-full font-post text-post-lg leading-relaxed text-on-surface bg-surface resize-y"
                    />
                    <p className="font-body text-body-md text-muted">
                      Edited or new sentences will show “No proof yet” when you finish editing.
                    </p>
                  </div>
                ) : (
                  <div className="font-post text-post-lg sm:text-headline-lg font-normal leading-relaxed text-on-surface flex flex-col gap-5">
                    {viewSegments.map(renderSegment)}
                  </div>
                )}
              </div>

              {(xTooLong || warnings.length > 0) && (
                <div role="alert" className="flex flex-col gap-1 p-3 rounded bg-recording-tint border border-border font-body text-body-md text-on-surface">
                  {xTooLong && <p>X draft is over {X_MAX_CHARS} characters.</p>}
                  {warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Mobile proof trigger */}
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="lg:hidden w-full bg-receipts-well text-on-receipts-well rounded px-4 py-3 flex items-center justify-between gap-3 text-left font-label text-label-lg"
          >
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-sm bg-proof-highlight text-on-proof-highlight font-headline text-label-lg">
                {receipts.length}
              </span>
              <span>Open proof receipts</span>
            </div>
            <span className="material-symbols-outlined text-[18px] text-receipts-well-muted" aria-hidden="true">expand_less</span>
          </button>
        </section>

        {/* Desktop full-height navy proof column */}
        <aside
          className="hidden lg:block bg-receipts-well text-on-receipts-well border-l border-border"
          aria-label="Proof receipts"
        >
          <ProofPanel
            receipts={receipts}
            selectedNumber={selectedNumber}
            onSelect={setSelectedNumber}
            missingInformation={missingInformation}
          />
        </aside>
      </main>

      {/* Bottom action bar */}
      <footer className="bg-surface border-t border-border shrink-0 px-4 sm:px-8 py-3 sm:py-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex-1 min-w-[280px] max-w-3xl flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-recording" aria-hidden="true">mic</span>
              <p className="font-label text-label-lg text-on-surface">Speak an edit</p>
              <span className="font-body text-body-md text-muted">Wording only. Facts must come from your receipts.</span>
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
              className="w-full rounded bg-background border border-border px-3 py-2 font-body text-body-md text-on-surface"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={applyVoiceEdit}
                disabled={rewriteLoading || !editInstruction.trim() || !draft}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-surface text-on-surface border border-border font-label text-label-lg hover:bg-background disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {rewriteLoading ? 'Applying...' : 'Apply edit'}
              </button>
              {undoDrafts[platform] && (
                <button type="button" onClick={undoEdit} className="font-label text-label-lg text-primary underline underline-offset-4">
                  Undo
                </button>
              )}
              {rewriteNotice && <span className="font-body text-body-md text-muted">{rewriteNotice}</span>}
              {rewriteDetail && <span className="font-body text-body-md text-muted">{rewriteDetail}</span>}
              {rewriteError && <span role="alert" className="font-body text-body-md text-recording">{rewriteError}</span>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 ml-auto">
            <span className="font-body text-body-md text-muted">
              AI-generated. Review before you post.
            </span>
            <button
              type="button"
              onClick={copyPost}
              disabled={!copyText.trim()}
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded bg-primary text-on-primary font-label text-label-sm sm:text-label-lg hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">content_copy</span>
              {copied ? 'Copied' : 'Copy post'}
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile proof bottom sheet */}
      {sheetOpen && (
        <div className="lg:hidden fixed inset-0 z-20 bg-on-background/40 flex flex-col justify-end">
          <button
            type="button"
            aria-label="Close proof sheet"
            onClick={() => setSheetOpen(false)}
            className="flex-1 w-full cursor-default"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Proof bottom sheet"
            className="bg-receipts-well text-on-receipts-well border-t border-border rounded-t-md px-4 pt-3 pb-5 flex flex-col gap-3 max-h-[68vh] overflow-y-auto"
          >
            <div className="w-10 h-1 rounded-full bg-receipts-well-muted mx-auto mb-1" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-headline-md text-on-receipts-well">Proof</h2>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="Close proof sheet"
                className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface text-on-surface border border-border"
              >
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
        </div>
      )}
    </div>
  )
}
