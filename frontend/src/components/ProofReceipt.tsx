import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import type { Receipt } from '../types'

type Props = {
  receipt: Receipt
  selected?: boolean
  onSelect?: () => void
  index?: number
}

const WAVE_HEIGHTS = [12, 20, 16, 24, 12, 20, 28, 16, 20, 12, 24, 16, 20, 12, 16, 8]

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `0:${String(s).padStart(2, '0')}`
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export default function ProofReceipt({ receipt, selected = false, onSelect, index = 0 }: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState<number | null>(receipt.kind === 'transcript' ? receipt.durationSeconds : null)
  const [showMore, setShowMore] = useState(false)

  useEffect(() => {
    if (receipt.kind !== 'transcript') return
    const audio = audioRef.current
    if (!audio) return
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onEnded = () => {
      setPlaying(false)
      setCurrentTime(0)
    }
    const onTime = () => setCurrentTime(audio.currentTime)
    const onMeta = () => {
      if (Number.isFinite(audio.duration)) setDuration(audio.duration)
    }
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('timeupdate', onTime)
    audio.addEventListener('loadedmetadata', onMeta)
    return () => {
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('timeupdate', onTime)
      audio.removeEventListener('loadedmetadata', onMeta)
    }
  }, [receipt])

  useEffect(() => {
    setDuration(receipt.kind === 'transcript' ? receipt.durationSeconds : null)
    setCurrentTime(0)
    setPlaying(false)
    setShowMore(false)
  }, [receipt])

  const togglePlay = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const audio = audioRef.current
    if (!audio || receipt.kind !== 'transcript' || !receipt.audioUrl) return
    if (playing) {
      audio.pause()
    } else {
      void audio.play().catch(() => setPlaying(false))
    }
  }

  const offset = index % 2 === 0 ? 'mr-3 sm:mr-5' : 'ml-3 sm:ml-5'
  const progress = duration && duration > 0 ? currentTime / duration : 0
  const activeBars = Math.round(progress * WAVE_HEIGHTS.length)
  const clock = duration ? formatClock(duration) : '--:--'
  const date = receipt.kind === 'github_commit' ? formatDate(receipt.date) : null

  const content = (
    <div
      className={`bg-surface text-on-surface px-4 sm:px-5 pt-3.5 sm:pt-4 pb-3 flex flex-col gap-3 border ${
        selected ? 'border-2 border-primary' : 'border-border'
      }`}
    >
      <header className="flex items-center justify-between gap-3 pb-2.5 border-b border-border">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-display text-headline-lg text-on-surface bg-proof-highlight px-2 py-0.5 rounded-sm leading-none shrink-0">
            {receipt.number}
          </span>
          <span className="font-label text-label-lg text-on-surface truncate">{receipt.label}</span>
        </div>
        {receipt.kind === 'transcript' && (
          <span className="font-body text-body-md text-muted tabular-nums shrink-0">{clock}</span>
        )}
        {receipt.kind === 'github_commit' && (
          <span className="font-mono text-[12px] text-muted shrink-0">{receipt.shortSha}</span>
        )}
      </header>

      {receipt.kind === 'transcript' && receipt.audioUrl && (
        <div className="flex items-center gap-3 p-2.5 bg-background border border-border rounded">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!receipt.audioUrl}
            aria-label={playing ? 'Pause voice memo' : 'Play voice memo'}
            className="w-8 h-8 rounded bg-primary text-on-primary flex items-center justify-center shrink-0 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true" style={{ fontVariationSettings: "'FILL' 1" }}>
              {playing ? 'pause' : 'play_arrow'}
            </span>
          </button>
          <div className="flex-1 flex items-center gap-1 h-7" aria-hidden="true">
            {WAVE_HEIGHTS.map((h, i) => (
              <span
                key={i}
                className={`w-1 rounded-full ${i <= activeBars && playing ? 'bg-primary' : 'bg-border-strong'}`}
                style={{ height: `${h}px` }}
              />
            ))}
          </div>
          <audio ref={audioRef} src={receipt.audioUrl} preload="metadata" />
        </div>
      )}

      {receipt.kind === 'transcript' && (
        <p className="font-body text-body-md text-on-surface text-pretty">“{receipt.transcript}”</p>
      )}

      {receipt.kind === 'github_commit' && (
        <div className="flex flex-col gap-2">
          <p className="font-body text-body-md text-on-surface text-pretty break-words">{receipt.message}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-body-md text-muted">
            <span>{receipt.repo}</span>
            {date && <span>{date}</span>}
            {receipt.author && <span>{receipt.author}</span>}
          </div>
          <a
            href={receipt.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-label text-label-lg text-primary underline underline-offset-4 self-start"
          >
            View on GitHub
          </a>
        </div>
      )}

      {receipt.kind === 'github_readme' && (() => {
        const lines = receipt.excerpt.split('\n').filter((l, i, arr) => !(l === '' && (i === 0 || arr[i - 1] === '')))
        const previewLines = lines.slice(0, 4).map((l) => l.length > 140 ? l.slice(0, 139).trimEnd() + '…' : l)
        const preview = previewLines.join('\n')
        const canExpand = lines.length > 4 || lines.some((l) => l.length > 140)
        const shown = showMore ? receipt.excerpt : preview
        return (
          <div className="flex flex-col gap-2">
            <p className={`font-body text-body-md text-on-surface text-pretty whitespace-pre-line break-words ${showMore ? 'max-h-56 overflow-y-auto' : ''}`}>{shown}</p>
            {canExpand && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShowMore((v) => !v) }}
                className="font-label text-label-lg text-primary underline underline-offset-4 self-start"
              >
                {showMore ? 'Show less' : 'Show more'}
              </button>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-body-md text-muted">
              <span>{receipt.repo}</span>
              <span>Project context, not today's work</span>
            </div>
            <a
              href={receipt.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="font-label text-label-lg text-primary underline underline-offset-4 self-start"
            >
              View repo
            </a>
          </div>
        )
      })()}
    </div>
  )

  return (
    <div
      data-proof-card={String(receipt.number)}
      role="button"
      tabIndex={0}
      aria-label={`Proof receipt ${receipt.number}: ${receipt.label}`}
      aria-pressed={selected}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (onSelect && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onSelect()
        }
      }}
      className={`relative ${index > 0 ? '-mt-2' : ''} ${offset} cursor-pointer text-left`}
    >
      {content}
      <svg className="w-full h-3 block" viewBox="0 0 320 12" preserveAspectRatio="none" aria-hidden="true">
        <polygon
          fill="#FFFFFF"
          points="0,0 320,0 320,2 312,12 304,2 296,12 288,2 280,12 272,2 264,12 256,2 248,12 240,2 232,12 224,2 216,12 208,2 200,12 192,2 184,12 176,2 168,12 160,2 152,12 144,2 136,12 128,2 120,12 112,2 104,12 96,2 88,12 80,2 72,12 64,2 56,12 48,2 40,12 32,2 24,12 16,2 8,12 0,2"
        />
      </svg>
    </div>
  )
}
