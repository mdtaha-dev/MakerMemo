import { useEffect, useRef, useState } from 'react'
import Drafts from './Drafts'
import type { Draft, GenerateResponse, Language, Platform, Tone } from './types'

type Status = 'idle' | 'recording' | 'uploading' | 'error'

const MAX_SECONDS = 25

function pickMimeType(): string | undefined {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
  ]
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

export default function App() {
  const [status, setStatus] = useState<Status>('idle')
  const [transcript, setTranscript] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(MAX_SECONDS)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [language, setLanguage] = useState<Language>('english')
  const [tone, setTone] = useState<Tone>('natural')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [editedDrafts, setEditedDrafts] = useState<Record<string, string>>({})
  const [generating, setGenerating] = useState(false)
  const [draftError, setDraftError] = useState<string | null>(null)

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const startedAtRef = useRef<number>(0)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
      }
      if (audioUrl) URL.revokeObjectURL(audioUrl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const clearTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }

  const startRecording = async () => {
    setError(null)
    setTranscript('')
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
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data)
        }
      }

      recorder.onerror = () => {
        setError('Recording failed. Please try again.')
        setStatus('error')
        clearTimer()
        stopStream()
      }

      recorder.onstop = async () => {
        clearTimer()
        stopStream()
        const actualMime = recorder.mimeType || mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: actualMime })
        chunksRef.current = []

        if (blob.size === 0) {
          setError('No audio was captured. Please try again.')
          setStatus('error')
          return
        }

        const url = URL.createObjectURL(blob)
        setAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev)
          return url
        })

        await uploadAudio(blob, actualMime)
      }

      recorder.start() // collect as a single chunk; onstop will finalize
      startedAtRef.current = Date.now()
      setStatus('recording')

      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000)
        const remaining = Math.max(0, MAX_SECONDS - elapsed)
        setSecondsLeft(remaining)
        if (remaining <= 0) {
          // Auto-stop at 25 seconds
          if (recorder.state === 'recording') {
            recorder.stop()
          }
        }
      }, 250)
    } catch (err) {
      // Handle microphone denial / permission issues
      const name = err instanceof DOMException ? err.name : ''
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError('Microphone access was denied. Please allow microphone permission and try again.')
      } else if (name === 'NotFoundError') {
        setError('No microphone was found. Please connect a microphone and try again.')
      } else {
        setError('Could not start recording. Please check microphone permissions.')
      }
      setStatus('error')
      clearTimer()
      stopStream()
    }
  }

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state === 'recording') {
      recorder.stop()
      // onstop handler will handle upload
    }
  }

  const uploadAudio = async (blob: Blob, mimeType: string) => {
    setStatus('uploading')
    setError(null)

    try {
      const baseMime = mimeType.split(';', 1)[0].trim() || 'audio/webm'
      const ext = extensionForMime(baseMime)
      const file = new File([blob], `recording.${ext}`, { type: baseMime })

      const form = new FormData()
      form.append('file', file)

      const resp = await fetch('/api/voice/transcribe', {
        method: 'POST',
        body: form,
      })

      const payload = await resp.json().catch(() => null)

      if (!resp.ok) {
        const message =
          payload && typeof payload.message === 'string'
            ? payload.message
            : 'Transcription failed. Please try again.'
        setError(message)
        setStatus('error')
        return
      }

      const text = payload && typeof payload.transcript === 'string' ? payload.transcript : ''
      setTranscript(text)
      setStatus('idle')
    } catch {
      setError('Could not reach the server. Make sure the backend is running.')
      setStatus('error')
    }
  }

  const createDrafts = async () => {
    const text = transcript.trim()
    if (!text) {
      setDraftError('Record or enter a transcript before creating drafts.')
      return
    }
    setGenerating(true)
    setDraftError(null)

    try {
      const resp = await fetch('/api/content/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evidence: [{ id: 'ev_1', type: 'transcript', text }],
          platforms: ['linkedin', 'x'],
          language,
          tone,
        }),
      })
      const payload = await resp.json().catch(() => null)
      if (!resp.ok) {
        const message =
          payload && typeof payload.message === 'string'
            ? payload.message
            : 'Could not create drafts. Please try again.'
        setDraftError(message)
        return
      }
      const data = payload as GenerateResponse
      if (data.message || data.drafts.every((d) => !d.content)) {
        setDrafts([])
        setEditedDrafts({})
        setDraftError(
          data.message || "Couldn't create a supported draft. Try again or add detail",
        )
        return
      }
      setDraftError(null)
      setDrafts(data.drafts)
      setEditedDrafts(
        Object.fromEntries(data.drafts.map((d) => [d.platform, d.content])),
      )
    } catch {
      setDraftError('Could not reach the server. Make sure the backend is running.')
    } finally {
      setGenerating(false)
    }
  }

  const handleDraftEdit = (platform: Platform, text: string) => {
    setEditedDrafts((prev) => ({ ...prev, [platform]: text }))
  }

  const canRecord = status === 'idle' || status === 'error'
  const canStop = status === 'recording'

  return (
    <main style={{ maxWidth: 760, margin: '40px auto', padding: '0 16px', fontFamily: 'system-ui, sans-serif' }}>
      <h1>MakerMemo</h1>
      <p>Record a short voice update (max 25 seconds) and get a transcript you can edit.</p>

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', margin: '16px 0' }}>
        <button onClick={startRecording} disabled={!canRecord}>
          {status === 'recording' ? 'Recording...' : 'Start recording'}
        </button>
        <button onClick={stopRecording} disabled={!canStop}>
          Stop
        </button>
        <span>
          Status: <strong>{status}</strong>
          {status === 'recording' ? ` (${secondsLeft}s left)` : ''}
        </span>
      </div>

      {error && (
        <div role="alert" style={{ margin: '12px 0', padding: 12, border: '1px solid #d33', color: '#900' }}>
          {error}
        </div>
      )}

      {audioUrl && (
        <div style={{ margin: '16px 0' }}>
          <p style={{ marginBottom: 8 }}>Recording preview:</p>
          <audio controls src={audioUrl} />
        </div>
      )}

      <div style={{ marginTop: 20 }}>
        <label htmlFor="transcript" style={{ display: 'block', marginBottom: 8, fontWeight: 600 }}>
          Transcript (editable)
        </label>
        <textarea
          id="transcript"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Your transcript will appear here after recording..."
          rows={10}
          style={{ width: '100%', padding: 10, fontSize: 14, lineHeight: 1.4 }}
        />
        <p style={{ color: '#555', fontSize: 13 }}>
          Correct the transcript before creating drafts. Only this text is used as evidence.
        </p>

        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
          <button type="button" onClick={createDrafts} disabled={generating || status === 'recording'}>
            {generating ? 'Creating drafts...' : 'Create drafts'}
          </button>
          <label htmlFor="language">
            Language:{' '}
            <select
              id="language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
            >
              <option value="english">English</option>
              <option value="hinglish">Hinglish</option>
            </select>
          </label>
          <label htmlFor="tone">
            Tone:{' '}
            <select
              id="tone"
              value={tone}
              onChange={(e) => setTone(e.target.value as Tone)}
            >
              <option value="natural">Natural</option>
              <option value="professional">Professional</option>
              <option value="casual">Casual</option>
              <option value="technical">Technical</option>
            </select>
          </label>
        </div>

        {draftError && (
          <div role="alert" style={{ marginTop: 12, padding: 12, border: '1px solid #d33', color: '#900' }}>
            {draftError}
          </div>
        )}
      </div>

      <Drafts drafts={drafts} edited={editedDrafts} onEdit={handleDraftEdit} />
    </main>
  )
}
