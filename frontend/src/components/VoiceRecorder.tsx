import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

const MAX_SECONDS = 25

type Status = 'idle' | 'recording' | 'uploading' | 'transcribing' | 'error' | 'denied'

type Props = {
  onTranscribed: (text: string) => void
  onAudioReady: (url: string | null, durationSeconds: number | null) => void
  onTypeInstead: () => void
  transcriptFocusRef: RefObject<HTMLTextAreaElement | null>
  recordLabel?: string
}

function pickMimeType(): string | undefined {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return type
    }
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
  return `0:${String(s).padStart(2, '0')}`
}

export default function VoiceRecorder({
  onTranscribed,
  onAudioReady,
  onTypeInstead,
  transcriptFocusRef,
  recordLabel = 'Record update',
}: Props) {
  const [status, setStatus] = useState<Status>('idle')
  const [secondsLeft, setSecondsLeft] = useState(MAX_SECONDS)
  const [error, setError] = useState<string | null>(null)

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const phaseTimerRef = useRef<number | null>(null)
  const startedAtRef = useRef<number>(0)
  const lastAudioRef = useRef<{ blob: Blob; mime: string } | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearTimers()
      stopStream()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const clearTimers = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (phaseTimerRef.current) {
      window.clearTimeout(phaseTimerRef.current)
      phaseTimerRef.current = null
    }
  }

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }

  const uploadAudio = async (blob: Blob, mimeType: string) => {
    if (!mountedRef.current) return
    setStatus('uploading')
    setError(null)
    phaseTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setStatus('transcribing')
    }, 350)

    try {
      const baseMime = mimeType.split(';', 1)[0].trim() || 'audio/webm'
      const file = new File([blob], `recording.${extensionForMime(baseMime)}`, { type: baseMime })
      const form = new FormData()
      form.append('file', file)

      const resp = await fetch('/api/voice/transcribe', { method: 'POST', body: form })
      const payload = await resp.json().catch(() => null)

      if (!resp.ok) {
        const message =
          payload && typeof payload.message === 'string'
            ? payload.message
            : 'Transcription failed. Your audio clip is still ready.'
        setError(message)
        setStatus('error')
        return
      }

      const text = payload && typeof payload.transcript === 'string' ? payload.transcript : ''
      onTranscribed(text)
      setStatus('idle')
    } catch {
      setError('Could not reach the server. Make sure the backend is running.')
      setStatus('error')
    } finally {
      if (phaseTimerRef.current) {
        window.clearTimeout(phaseTimerRef.current)
        phaseTimerRef.current = null
      }
    }
  }

  const startRecording = async () => {
    setError(null)
    setSecondsLeft(MAX_SECONDS)

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser.')
      setStatus('error')
      return
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('MediaRecorder is not supported in this browser.')
      setStatus('error')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream

      const mimeType = pickMimeType()
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      mediaRecorderRef.current = recorder
      chunksRef.current = []

      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data)
      }

      recorder.onerror = () => {
        setError('Recording failed. Please try again.')
        setStatus('error')
        clearTimers()
        stopStream()
      }

      recorder.onstop = () => {
        clearTimers()
        stopStream()
        const actualMime = recorder.mimeType || mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: actualMime })
        chunksRef.current = []
        const elapsed = Math.min(MAX_SECONDS, Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)))

        if (blob.size === 0) {
          setError('No audio was captured. Please try again.')
          setStatus('error')
          return
        }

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
        if (remaining <= 0 && recorder.state === 'recording') {
          recorder.stop()
        }
      }, 250)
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
      clearTimers()
      stopStream()
    }
  }

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state === 'recording') recorder.stop()
  }

  const toggleRecording = () => {
    if (status === 'recording') stopRecording()
    else void startRecording()
  }

  const retry = () => {
    const last = lastAudioRef.current
    if (last) void uploadAudio(last.blob, last.mime)
    else void startRecording()
  }

  return (
    <div className="bg-surface border border-border rounded p-4 sm:p-6 flex flex-col gap-4">
      {status === 'idle' && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={toggleRecording}
              className="inline-flex items-center gap-3 px-5 sm:px-6 py-3.5 sm:py-4 rounded bg-recording text-on-recording hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recording focus-visible:ring-offset-2"
            >
              <span className="material-symbols-outlined text-[22px] sm:text-[24px]" aria-hidden="true" style={{ fontVariationSettings: "'FILL' 1" }}>mic</span>
              <span className="font-headline text-headline-md">{recordLabel}</span>
              <span className="font-headline text-headline-md tabular-nums bg-surface text-recording px-2 py-0.5 rounded-sm">
                {formatDuration(secondsLeft)}
              </span>
            </button>
            <div className="flex flex-col gap-0.5">
              <span className="font-title text-title-sm text-on-surface">25-second limit</span>
              <span className="font-body text-body-md text-muted">Click to stop early when you finish.</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onTypeInstead}
            className="font-label text-label-lg text-primary underline underline-offset-4 hover:opacity-80"
          >
            Type instead
          </button>
        </div>
      )}

      {status === 'recording' && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={toggleRecording}
              aria-label="Stop recording"
              className="inline-flex items-center gap-3 px-5 sm:px-6 py-3.5 sm:py-4 rounded bg-recording text-on-recording hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recording focus-visible:ring-offset-2"
            >
              <span className="material-symbols-outlined text-[22px] sm:text-[24px]" aria-hidden="true" style={{ fontVariationSettings: "'FILL' 1" }}>graphic_eq</span>
              <span className="font-headline text-headline-md">Recording</span>
              <span className="font-headline text-headline-md tabular-nums bg-surface text-recording px-2 py-0.5 rounded-sm">
                {formatDuration(secondsLeft)}
              </span>
            </button>
            <div className="flex flex-col gap-0.5">
              <span className="font-title text-title-sm text-on-surface">Click to stop early</span>
              <span className="font-body text-body-md text-muted">Auto-stops at 25 seconds.</span>
            </div>
          </div>
        </div>
      )}

      {status === 'uploading' && (
        <div className="flex items-center justify-between gap-4 p-4 rounded bg-background border border-border" role="status">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-[22px] text-primary" aria-hidden="true">cloud_upload</span>
            <div className="flex flex-col gap-0.5">
              <span className="font-title text-title-sm text-on-surface">Uploading audio</span>
              <span className="font-body text-body-md text-muted">Sending your voice memo for transcription.</span>
            </div>
          </div>
          <span className="font-label text-label-lg text-primary">Working...</span>
        </div>
      )}

      {status === 'transcribing' && (
        <div className="flex items-center justify-between gap-4 p-4 rounded bg-primary-tint border border-border" role="status">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-[22px] text-primary" aria-hidden="true">subtitles</span>
            <div className="flex flex-col gap-0.5">
              <span className="font-title text-title-sm text-on-surface">Transcribing audio</span>
              <span className="font-body text-body-md text-muted">Turning speech into an editable transcript.</span>
            </div>
          </div>
          <span className="font-label text-label-lg text-primary">Working...</span>
        </div>
      )}

      {(status === 'error' || status === 'denied') && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-4 p-4 rounded bg-recording-tint border border-border">
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined text-[20px] text-recording shrink-0 mt-0.5" aria-hidden="true">
              {status === 'denied' ? 'mic_off' : 'error'}
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="font-title text-title-sm text-on-surface">
                {status === 'denied' ? 'Microphone access denied' : 'Transcription failed'}
              </span>
              <span className="font-body text-body-md text-on-surface">{error}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {lastAudioRef.current && status === 'error' && (
              <button
                type="button"
                onClick={retry}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-recording text-on-recording font-label text-label-lg"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">refresh</span>
                Retry
              </button>
            )}
            <button
              type="button"
              onClick={onTypeInstead}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-surface text-on-surface border border-border font-label text-label-lg"
            >
              Type instead
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
