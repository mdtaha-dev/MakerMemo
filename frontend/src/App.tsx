import { useEffect, useState } from 'react'
import DraftEditor from './components/DraftEditor'
import NewCheckIn from './components/NewCheckIn'
import type { CheckIn, Draft, GenerateResponse, Language, Tone } from './types'

const NO_SUPPORTED_DRAFT_MESSAGE = "Couldn't create a supported draft. Try again or add detail"

export default function App() {
  const [screen, setScreen] = useState<'check-in' | 'editor'>('check-in')
  const [checkIn, setCheckIn] = useState<CheckIn>({
    transcript: '',
    audioUrl: null,
    durationSeconds: null,
    language: 'english',
    tone: 'natural',
  })
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [draftError, setDraftError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (checkIn.audioUrl) URL.revokeObjectURL(checkIn.audioUrl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleAudioReady = (url: string | null, durationSeconds: number | null) => {
    setCheckIn((prev) => {
      if (prev.audioUrl && prev.audioUrl !== url) URL.revokeObjectURL(prev.audioUrl)
      return { ...prev, audioUrl: url, durationSeconds }
    })
  }

  const createDrafts = async () => {
    const text = checkIn.transcript.trim()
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
          language: checkIn.language,
          tone: checkIn.tone,
        }),
      })
      const payload = await resp.json().catch(() => null)
      if (!resp.ok) {
        const msg =
          payload && typeof payload.message === 'string'
            ? payload.message
            : 'Could not create drafts. Please try again.'
        setDraftError(msg)
        return
      }
      const data = payload as GenerateResponse
      if (data.message || data.drafts.every((d) => !d.content)) {
        setDrafts([])
        setMessage(data.message || NO_SUPPORTED_DRAFT_MESSAGE)
        setDraftError(data.message || NO_SUPPORTED_DRAFT_MESSAGE)
        return
      }
      setDrafts(data.drafts)
      setMessage(data.message)
      setDraftError(null)
      setScreen('editor')
    } catch {
      setDraftError('Could not reach the server. Make sure the backend is running.')
    } finally {
      setGenerating(false)
    }
  }

  return screen === 'editor' && drafts.length > 0 ? (
    <DraftEditor
      checkIn={checkIn}
      drafts={drafts}
      message={message}
      onNewCheckIn={() => setScreen('check-in')}
    />
  ) : (
    <NewCheckIn
      checkIn={checkIn}
      onTranscriptChange={(text) =>
        setCheckIn((prev) => ({ ...prev, transcript: text }))
      }
      onAudioReady={handleAudioReady}
      onLanguageChange={(language: Language) =>
        setCheckIn((prev) => ({ ...prev, language }))
      }
      onToneChange={(tone: Tone) => setCheckIn((prev) => ({ ...prev, tone }))}
      onGenerate={() => void createDrafts()}
      generating={generating}
      error={draftError}
      hasDrafts={drafts.length > 0}
      onBackToEditor={() => setScreen('editor')}
    />
  )
}
