import { useRef } from 'react'
import Header from './Header'
import ProofPanel from './ProofPanel'
import VoiceRecorder from './VoiceRecorder'
import type { CheckIn, Language, Receipt, Tone } from '../types'

type Props = {
  checkIn: CheckIn
  onTranscriptChange: (text: string) => void
  onAudioReady: (url: string | null, durationSeconds: number | null) => void
  onLanguageChange: (language: Language) => void
  onToneChange: (tone: Tone) => void
  onGenerate: () => void
  generating: boolean
  error: string | null
  onBackToEditor?: () => void
  hasDrafts?: boolean
}

const TONES: Tone[] = ['natural', 'professional', 'casual', 'technical']

export default function NewCheckIn({
  checkIn,
  onTranscriptChange,
  onAudioReady,
  onLanguageChange,
  onToneChange,
  onGenerate,
  generating,
  error,
  onBackToEditor,
  hasDrafts = false,
}: Props) {
  const transcriptRef = useRef<HTMLTextAreaElement | null>(null)
  const ready = checkIn.transcript.trim().length > 0

  const receipts: Receipt[] = ready
    ? [
        {
          id: 'ev_1',
          number: 1,
          label: 'Voice memo',
          transcript: checkIn.transcript.trim(),
          audioUrl: checkIn.audioUrl,
          durationSeconds: checkIn.durationSeconds,
        },
      ]
    : []

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        section="New check-in"
        right={
          hasDrafts && onBackToEditor ? (
            <button
              type="button"
              onClick={onBackToEditor}
              className="font-label text-label-lg text-primary underline underline-offset-4 hover:opacity-80"
            >
              Back to draft editor
            </button>
          ) : undefined
        }
      />

      <main className="flex-1 w-full grid grid-cols-1 lg:grid-cols-[3fr_2fr] items-stretch">
        <section className="bg-background px-4 sm:px-8 py-6 sm:py-8 flex flex-col gap-5" aria-label="Voice check-in capture">
          <div className="flex flex-col gap-1 max-w-3xl w-full">
            <h1 className="font-display text-display-md-mobile sm:text-display-md text-on-background text-balance">
              Speak what you built
            </h1>
            <p className="font-body text-body-lg text-muted">
              Record a 25-second update, check the transcript, then create your drafts.
            </p>
          </div>

          <div className="flex flex-col gap-5 max-w-3xl w-full">
            <VoiceRecorder
              onTranscribed={onTranscriptChange}
              onAudioReady={onAudioReady}
              onTypeInstead={() => transcriptRef.current?.focus()}
              transcriptFocusRef={transcriptRef}
            />

            <section className="bg-surface border border-border rounded p-4 sm:p-7 flex flex-col gap-4" aria-label="Editable transcript">
              <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-border">
                <h2 className="font-headline text-headline-md text-on-surface">Editable transcript</h2>
                <span className="font-label text-label-sm text-on-surface bg-background border border-border rounded px-2.5 py-1">
                  {ready ? 'Receipt #1' : 'No transcript yet'}
                </span>
              </div>

              <label htmlFor="checkin-transcript" className="sr-only">
                Editable transcript
              </label>
              <textarea
                id="checkin-transcript"
                ref={transcriptRef}
                value={checkIn.transcript}
                onChange={(e) => onTranscriptChange(e.target.value)}
                placeholder="Record a voice update, or type what you built here."
                rows={5}
                className="w-full font-post text-post-lg leading-relaxed text-on-surface bg-surface placeholder:text-muted resize-y"
              />

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-3 sm:gap-4 pt-3 border-t border-border">
                <div className="flex flex-col gap-1.5 min-w-0">
                  <label htmlFor="draft-language" className="font-label text-label-sm text-muted">
                    Language
                  </label>
                  <select
                    id="draft-language"
                    value={checkIn.language}
                    onChange={(e) => onLanguageChange(e.target.value as Language)}
                    className="w-full sm:w-auto rounded bg-background border border-border text-on-surface font-label text-label-lg px-3 py-2"
                  >
                    <option value="english">English</option>
                    <option value="hinglish">Hinglish</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5 min-w-0">
                  <label htmlFor="draft-tone" className="font-label text-label-sm text-muted">
                    Tone
                  </label>
                  <select
                    id="draft-tone"
                    value={checkIn.tone}
                    onChange={(e) => onToneChange(e.target.value as Tone)}
                    className="w-full sm:w-auto rounded bg-background border border-border text-on-surface font-label text-label-lg px-3 py-2 capitalize"
                  >
                    {TONES.map((tone) => (
                      <option key={tone} value={tone}>{tone}</option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={onGenerate}
                  disabled={!ready || generating}
                  className="col-span-2 sm:ml-auto w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-primary text-on-primary font-label text-label-lg hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  {generating ? 'Creating drafts...' : 'Create drafts'}
                </button>
              </div>

              {error && (
                <div role="alert" className="p-3.5 rounded bg-recording-tint border border-border font-body text-body-md text-on-surface">
                  {error}
                </div>
              )}

              <p className="font-body text-body-md text-muted">
                Drafts stay unpublished. Every supported sentence links back to your transcript.
              </p>
            </section>
          </div>
        </section>

        <aside
          className="bg-receipts-well text-on-receipts-well border-t lg:border-t-0 lg:border-l border-border"
          aria-label="Proof receipts"
        >
          <ProofPanel receipts={receipts} selectedNumber={receipts.length ? 1 : null} onSelect={() => {}} />
        </aside>
      </main>
    </div>
  )
}
