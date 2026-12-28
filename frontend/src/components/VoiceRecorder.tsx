import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { playSound, unlockSound } from '../lib/sound'

const MAX_SECONDS = 30
const BAR_COUNT = 18

type Status = 'idle' | 'recording' | 'uploading' | 'transcribing' | 'error' | 'denied'

type Props = {
  onTranscribed: (text: string) => void
  onAudioReady: (url: string | null, durationSeconds: number | null) => void
  onTypeInstead: () => void
  transcriptFocusRef: RefObject<HTMLTextAreaElement | null>
  recordLabel?: string
  variant?: 'card' | 'hero'
}

function pickMimeType(): string | undefined {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) return type
  }
  return undefined
}

function extensionForMime(mime: string): string {
  const base = mime.split(';', 1)[0].trim().toLowerCase()
  if (base === 'audio/mp4' || base === 'video/mp4') return 'mp4'
  if (base === 'audio/wav' || base === 'audio/wave' || base === 'audio/x-wav') return 'wav'
  return 'webm'
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `00:${String(s).padStart(2, '0')}`
}

/** Mic button with tactile press-in and two outward rings on tap. */
function MicControl({ label, size, onTap }: { label: string; size: 'hero' | 'card'; onTap: () => void }) {
  const [pressing, setPressing] = useState(false)
  const [tapId, setTapId] = useState(0)
  const tap = () => {
    unlockSound()
    setTapId((n) => n + 1)
    setPressing(false)
    window.requestAnimationFrame(() => setPressing(true))
    onTap()
  }
  const ringSize = size === 'hero' ? 'w-36 h-36 sm:w-48 sm:h-48' : 'w-20 h-20'
  const buttonSize = size === 'hero' ? 'w-24 h-24 sm:w-28 sm:h-28' : 'w-16 h-16'
  const iconSize = size === 'hero' ? 'text-[36px] sm:text-[42px]' : 'text-[28px]'

  return (
    <div className="relative flex items-center justify-center">
      {tapId > 0 && (
        <>
          <span key={`ring-1-${tapId}`} className={`mic-ring-out absolute rounded-full bg-primary/25 ${ringSize}`} aria-hidden="true" />
          <span key={`ring-2-${tapId}`} className={`mic-ring-out mic-ring-out-delay absolute rounded-full bg-primary/20 ${ringSize}`} aria-hidden="true" />
        </>
      )}
      {size === 'hero' ? (
        <>
          <div className="mic-ring-outer absolute w-36 h-36 sm:w-48 sm:h-48 rounded-full bg-surface/55" aria-hidden="true" />
          <div className="mic-ring-inner absolute w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-surface/80" aria-hidden="true" />
        </>
      ) : (
        <div className="mic-ring absolute w-20 h-20 rounded-full bg-surface/80" aria-hidden="true" />
      )}
      <button
        type="button"
        onClick={tap}
        onAnimationEnd={() => setPressing(false)}
        aria-label={label}
        className={`relative z-10 ${buttonSize} rounded-full bg-primary text-on-primary soft-mic-shadow flex items-center justify-center active:scale-90 ${pressing ? 'mic-press' : ''}`}
      >
        <span className={`material-symbols-outlined ${iconSize}`} aria-hidden="true">mic</span>
      </button>
    </div>
  )
}

export default function VoiceRecorder({
  onTranscribed,
  onAudioReady,
  onTypeInstead,
  recordLabel = 'Record update',
  variant = 'card',
}: Props) {
  const [status, setStatus] = useState<Status>('idle')
  const [secondsLeft, setSecondsLeft] = useState(MAX_SECONDS)
  const [error, setError] = useState<string | null>(null)
  const [levels, setLevels] = useState<number[]>(() => Array(BAR_COUNT).fill(0.2))

  const levelsRef = useRef<number[]>(Array(BAR_COUNT).fill(0.2))
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const phaseTimerRef = useRef<number | null>(null)
  const startedAtRef = useRef<number>(0)
  const lastAudioRef = useRef<{ blob: Blob; mime: string } | null>(null)
  const mountedRef = useRef(true)
  const discardRef = useRef(false)
  const startingRef = useRef(false)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearTimers()
      stopAudioAnalysis()
      stopStream()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const clearTimers = () => {
    if (timerRef.current) { window.clearInterval(timerRef.current); timerRef.current = null }
    if (phaseTimerRef.current) { window.clearTimeout(phaseTimerRef.current); phaseTimerRef.current = null }
  }

  const stopStream = () => {
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null }
  }

  const stopAudioAnalysis = () => {
    if (rafRef.current) { window.cancelAnimationFrame(rafRef.current); rafRef.current = null }
    analyserRef.current = null
    if (audioCtxRef.current) { void audioCtxRef.current.close().catch(() => {}); audioCtxRef.current = null }
    levelsRef.current = Array(BAR_COUNT).fill(0.2)
    setLevels(levelsRef.current)
  }

  const startAudioAnalysis = (stream: MediaStream) => {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext
      if (!Ctx) return
      const ctx = new Ctx()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 64
      analyser.smoothingTimeConstant = 0.85
      const source = ctx.createMediaStreamSource(stream)
      source.connect(analyser)
      audioCtxRef.current = ctx
      analyserRef.current = analyser
      const data = new Uint8Array(analyser.frequencyBinCount)
      const tick = () => {
        const a = analyserRef.current
        if (!a || !mountedRef.current) return
        a.getByteFrequencyData(data)
        const step = Math.max(1, Math.floor(data.length / BAR_COUNT))
        const prev = levelsRef.current
        const next: number[] = []
        for (let i = 0; i < BAR_COUNT; i++) {
          const slice = Array.from(data.slice(i * step, i * step + step))
          const avg = slice.length ? slice.reduce((s, v) => s + v, 0) / slice.length : 0
          const raw = Math.max(0.12, Math.min(1, avg / 140))
          // Smooth volume tracking so bars glide instead of jumping.
          next.push(prev[i] * 0.7 + raw * 0.3)
        }
        levelsRef.current = next
        setLevels(next)
        rafRef.current = window.requestAnimationFrame(tick)
      }
      rafRef.current = window.requestAnimationFrame(tick)
    } catch {
      // Visualisation is optional; recording must still work.
    }
  }

  const uploadAudio = async (blob: Blob, mimeType: string) => {
    if (!mountedRef.current) return
    setStatus('uploading')
    setError(null)
    phaseTimerRef.current = window.setTimeout(() => { if (mountedRef.current) setStatus('transcribing') }, 350)
    try {
      const baseMime = mimeType.split(';', 1)[0].trim() || 'audio/webm'
      const file = new File([blob], `recording.${extensionForMime(baseMime)}`, { type: baseMime })
      const form = new FormData()
      form.append('file', file)
      const resp = await fetch('/api/voice/transcribe', { method: 'POST', body: form })
      const payload = await resp.json().catch(() => null)
      if (!resp.ok) {
        const message = payload && typeof payload.message === 'string' ? payload.message : 'Transcription failed. Your audio clip is still ready.'
        setError(message)
        setStatus('error')
        void playSound('error')
        return
      }
      const text = payload && typeof payload.transcript === 'string' ? payload.transcript : ''
      onTranscribed(text)
      setStatus('idle')
    } catch {
      setError('Could not reach the server. Make sure the backend is running.')
      setStatus('error')
      void playSound('error')
    } finally {
      if (phaseTimerRef.current) { window.clearTimeout(phaseTimerRef.current); phaseTimerRef.current = null }
    }
  }

  const startRecording = async () => {
    if (startingRef.current) return
    startingRef.current = true
    setError(null)
    setSecondsLeft(MAX_SECONDS)
    discardRef.current = false
    // Start tone must finish before the mic begins recording.
    await playSound('recordStart').catch(() => {})
    try {
      if (!navigator.mediaDevices?.getUserMedia) { setError('Microphone recording is not supported in this browser.'); setStatus('error'); void playSound('error'); return }
      if (typeof MediaRecorder === 'undefined') { setError('MediaRecorder is not supported in this browser.'); setStatus('error'); void playSound('error'); return }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      startAudioAnalysis(stream)
      const mimeType = pickMimeType()
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      mediaRecorderRef.current = recorder
      chunksRef.current = []
      recorder.ondataavailable = (e: BlobEvent) => { if (e.data && e.data.size > 0) chunksRef.current.push(e.data) }
      recorder.onerror = () => { setError('Recording failed. Please try again.'); setStatus('error'); void playSound('error'); clearTimers(); stopAudioAnalysis(); stopStream() }
      recorder.onstop = () => {
        clearTimers()
        stopAudioAnalysis()
        stopStream()
        if (discardRef.current) {
          chunksRef.current = []
          discardRef.current = false
          setSecondsLeft(MAX_SECONDS)
          setStatus('idle')
          return
        }
        // Stop tone plays only after recording has stopped.
        void playSound('recordStop')
        const actualMime = recorder.mimeType || mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: actualMime })
        chunksRef.current = []
        const elapsed = Math.min(MAX_SECONDS, Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)))
        if (blob.size === 0) { setError('No audio was captured. Please try again.'); setStatus('error'); return }
        const url = URL.createObjectURL(blob)
        lastAudioRef.current = { blob, mime: actualMime }
        onAudioReady(url, elapsed)
        void uploadAudio(blob, actualMime)
      }
      recorder.start()
      startedAtRef.current = Date.now()
      setStatus('recording')
      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000)
        const remaining = Math.max(0, MAX_SECONDS - elapsed)
        setSecondsLeft(remaining)
        if (remaining <= 0 && recorder.state === 'recording') recorder.stop()
      }, 200)
    } catch (err) {
      const name = err instanceof DOMException ? err.name : ''
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError('Allow microphone permission in your browser settings, or type your update below.')
        setStatus('denied')
      } else if (name === 'NotFoundError') {
        setError('No microphone was found. Please connect a microphone or type your update below.')
        setStatus('error')
      } else {
        setError('Could not start recording. Check microphone permissions or type your update below.')
        setStatus('error')
      }
      void playSound('error')
      clearTimers(); stopAudioAnalysis(); stopStream()
    } finally {
      startingRef.current = false
    }
  }

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state === 'recording') recorder.stop()
  }

  const cancelRecording = () => {
    const recorder = mediaRecorderRef.current
    discardRef.current = true
    if (recorder && recorder.state === 'recording') recorder.stop()
    else { clearTimers(); stopAudioAnalysis(); stopStream(); setSecondsLeft(MAX_SECONDS); setStatus('idle') }
  }

  const retry = () => {
    const last = lastAudioRef.current
    if (last) void uploadAudio(last.blob, last.mime)
    else void startRecording()
  }

  const Waveform = ({ live = false }: { live?: boolean }) => (
    <div
      className={`w-full rounded-3xl px-5 sm:px-8 py-6 sm:py-8 flex items-end justify-between gap-1.5 sm:gap-2 h-32 sm:h-36 ${live ? 'glass-soft' : ''}`}
      aria-label={live ? 'Live audio waveform' : 'Waveform'}
    >
      {levels.map((level, i) => (
        <span
          key={i}
          className="w-1.5 h-full rounded-full bg-primary/70 origin-bottom will-change-transform transition-[transform,opacity] duration-100 ease-out"
          style={{
            transform: `scaleY(${Math.max(0.1, live ? level : level * 0.48)})`,
            opacity: 0.45 + level * 0.55,
          }}
        />
      ))}
    </div>
  )

  if (status === 'recording') {
    return (
      <div className={variant === 'hero' ? 'w-full flex flex-col items-center gap-8' : 'glass-surface rounded-3xl p-5 sm:p-8 flex flex-col items-center gap-6'}>
        <div className="glass-pill px-5 py-2.5 rounded-full inline-flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-recording shrink-0" aria-hidden="true"></span>
          <span className="font-geometric text-title-sm text-on-surface">Listening</span>
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <span className="font-geometric text-display-xl-mobile sm:text-display-xl text-on-surface tabular-nums">{formatDuration(MAX_SECONDS - secondsLeft)}</span>
          <span className="font-geometric text-body-md sm:text-body-lg text-muted tabular-nums">of {formatDuration(MAX_SECONDS)}</span>
        </div>
        <Waveform live />
        <div className="flex items-center justify-center gap-4 sm:gap-5 w-full max-w-md">
          <button type="button" onClick={stopRecording} className="glass-pill flex-1 py-4 px-6 rounded-full inline-flex items-center justify-center gap-2.5 font-geometric text-title-sm text-recording">
            <span className="material-symbols-outlined text-[20px]" style={{ fontVariationSettings: "'FILL' 1" }} aria-hidden="true">stop_circle</span>
            <span>Stop</span>
          </button>
          <button type="button" onClick={cancelRecording} className="glass-pill flex-1 py-4 px-6 rounded-full inline-flex items-center justify-center font-geometric text-title-sm text-on-surface">
            Cancel
          </button>
        </div>
      </div>
    )
  }

  if (status === 'uploading' || status === 'transcribing') {
    const label = status === 'uploading' ? 'Uploading audio' : 'Transcribing audio'
    const detail = status === 'uploading' ? 'Sending your voice memo for transcription.' : 'Turning speech into an editable transcript.'
    return (
      <div className="glass-surface rounded-3xl p-6 sm:p-8 flex flex-col gap-5" role="status">
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse shrink-0" aria-hidden="true"></span>
          <span className="font-geometric text-title-sm text-on-surface">{label}</span>
        </div>
        <Waveform />
        <p className="font-geometric text-body-md text-muted text-center">{detail}</p>
      </div>
    )
  }

  if (status === 'error' || status === 'denied') {
    return (
      <div role="alert" className="glass-surface rounded-3xl p-5 sm:p-6 flex flex-col gap-4 border border-recording/20">
        <div className="flex items-start gap-3">
          <span className="material-symbols-outlined text-[20px] text-recording shrink-0 mt-0.5" aria-hidden="true">{status === 'denied' ? 'mic_off' : 'error'}</span>
          <div className="flex flex-col gap-0.5">
            <span className="font-geometric text-title-sm text-on-surface">{status === 'denied' ? 'Microphone access denied' : 'Transcription failed'}</span>
            <span className="font-geometric text-body-md text-muted">{error}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastAudioRef.current && status === 'error' && (
            <button type="button" onClick={retry} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-recording text-on-recording font-geometric text-label-lg">Retry</button>
          )}
          <button type="button" onClick={() => void startRecording()} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-primary text-on-primary font-geometric text-label-lg">Record again</button>
          <button type="button" onClick={onTypeInstead} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full glass-pill font-geometric text-label-lg text-on-surface">Type instead</button>
        </div>
      </div>
    )
  }

  // idle
  if (variant === 'hero') {
    return (
      <div className="flex flex-col items-center gap-10">
        <div className="flex items-center justify-center gap-4 sm:gap-8 w-full">
          <div className="flex items-center gap-1.5 sm:gap-2 h-16 sm:h-20" aria-hidden="true">
            {[5,9,14,8,16,10,6,12].map((h, i) => <span key={i} className={`w-1 rounded-full bg-primary/55 wave-bar-${(i % 6) + 1}`} style={{ height: `${h * 4}px` }} />)}
          </div>
          <MicControl label={recordLabel} size="hero" onTap={() => void startRecording()} />
          <div className="flex items-center gap-1.5 sm:gap-2 h-16 sm:h-20" aria-hidden="true">
            {[12,6,10,16,8,14,9,5].map((h, i) => <span key={i} className={`w-1 rounded-full bg-primary/55 wave-bar-${((i + 2) % 6) + 1}`} style={{ height: `${h * 4}px` }} />)}
          </div>
        </div>
        <div className="flex flex-col items-center gap-2">
          <p className="font-geometric text-title-sm text-on-surface">{recordLabel} · tap the mic to start</p>
          <p className="font-geometric text-body-md text-muted">30-second limit. Audio is not stored.</p>
          <button type="button" onClick={onTypeInstead} className="font-geometric text-label-lg text-primary underline underline-offset-4">Type instead</button>
        </div>
      </div>
    )
  }

  return (
    <div className="glass-surface rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        <MicControl label={recordLabel} size="card" onTap={() => void startRecording()} />
        <div className="flex flex-col gap-0.5">
          <span className="font-geometric text-title-sm text-on-surface">{recordLabel}</span>
          <span className="font-geometric text-body-md text-muted">30-second limit. Tap to record.</span>
        </div>
      </div>
      <button type="button" onClick={onTypeInstead} className="font-geometric text-label-lg text-primary underline underline-offset-4">Type instead</button>
    </div>
  )
}
