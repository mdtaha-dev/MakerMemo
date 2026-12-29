import { useRef, useState } from 'react'
import AiryShell from './AiryShell'
import ProofPanel from './ProofPanel'
import VoiceRecorder from './VoiceRecorder'
import type { CheckIn, GitHubContext, Language, Receipt, Tone } from '../types'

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
  repoUrl: string
  onRepoUrlChange: (value: string) => void
  onLoadGitHub: () => void
  github: GitHubContext | null
  githubLoading: boolean
  githubError: string | null
  selectedCommitShas: string[]
  onToggleCommit: (sha: string) => void
  includeReadme: boolean
  onIncludeReadmeChange: (value: boolean) => void
  authAction?: import('react').ReactNode
  privacyNotice?: string
  projectPicker?: import('react').ReactNode
}

const TONES: Tone[] = ['natural', 'professional', 'casual', 'technical']
const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'english', label: 'English' },
  { value: 'hinglish', label: 'Hinglish' },
  { value: 'tamil', label: 'Tamil' },
  { value: 'kannada', label: 'Kannada' },
  { value: 'malayalam', label: 'Malayalam' },
]
const MAX_GITHUB_SELECTIONS = 5
const MAX_TRANSCRIPT_CHARS = 2000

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
  repoUrl,
  onRepoUrlChange,
  onLoadGitHub,
  github,
  githubLoading,
  githubError,
  selectedCommitShas,
  onToggleCommit,
  includeReadme,
  onIncludeReadmeChange,
  authAction,
  privacyNotice,
  projectPicker,
}: Props) {
  const transcriptRef = useRef<HTMLTextAreaElement | null>(null)
  const [optionsOpen, setOptionsOpen] = useState(true)
  const ready = checkIn.transcript.trim().length > 0

  const receipts: Receipt[] = []
  let number = 1
  if (ready) {
    receipts.push({
      id: 'ev_1',
      number: number++,
      kind: 'transcript',
      label: 'Voice memo',
      transcript: checkIn.transcript.trim(),
      audioUrl: checkIn.audioUrl,
      durationSeconds: checkIn.durationSeconds,
    })
  }
  if (github) {
    for (const commit of github.commits.filter((c) => selectedCommitShas.includes(c.sha)).slice(0, MAX_GITHUB_SELECTIONS)) {
      receipts.push({
        id: `gh_commit_preview_${commit.sha}`,
        number: number++,
        kind: 'github_commit',
        label: 'GitHub commit',
        shortSha: commit.short_sha,
        message: commit.message,
        date: commit.date,
        author: commit.author,
        htmlUrl: commit.html_url,
        repo: github.repo,
      })
    }
    if (includeReadme && github.readme_excerpt) {
      receipts.push({
        id: 'gh_readme_preview',
        number: number++,
        kind: 'github_readme',
        label: 'README',
        repo: github.repo,
        excerpt: github.readme_excerpt,
        repoUrl: github.url,
      })
    }
  }

  return (
    <AiryShell>
      <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-3 mb-6">
        {hasDrafts && onBackToEditor ? (
          <button type="button" onClick={onBackToEditor} className="btn btn-quiet -ml-2 px-2 text-muted">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span>
            Back to draft editor
          </button>
        ) : null}
        <div className="flex items-center gap-2 ml-auto">
          {authAction}
        </div>
      </div>

      <main className="flex flex-col items-center gap-8 sm:gap-10 max-w-3xl mx-auto">
        <h1 className="font-geometric text-display-md-mobile sm:text-display-md text-on-surface text-center">
          New check-in
        </h1>

        <VoiceRecorder
          onTranscribed={onTranscriptChange}
          onAudioReady={onAudioReady}
          onTypeInstead={() => transcriptRef.current?.focus()}
          transcriptFocusRef={transcriptRef}
          variant="hero"
        />

        <section className="glass-surface sheet-enter w-full rounded-3xl p-6 sm:p-8 flex flex-col gap-5" aria-label="Check-in options">
          <button
            type="button"
            aria-expanded={optionsOpen}
            aria-controls="checkin-options"
            onClick={() => setOptionsOpen((v) => !v)}
            className="btn btn-quiet w-full justify-between px-2 text-left"
          >
            <span className="font-geometric text-headline-md text-on-surface">Check-in options</span>
            <span className={`material-symbols-outlined text-[22px] text-muted transition-transform duration-150 ${optionsOpen ? '' : 'rotate-180'}`} aria-hidden="true">expand_less</span>
          </button>

          {optionsOpen && (
            <div id="checkin-options" className="flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                {projectPicker ? (
                  <div className="[&>label]:font-geometric [&>label]:text-label-sm [&>label]:text-muted">
                    {projectPicker}
                  </div>
                ) : null}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="repo-url" className="font-geometric text-label-sm text-muted">Public GitHub repo URL</label>
                  <div className="flex items-center gap-2">
                    <input
                      id="repo-url"
                      type="url"
                      value={repoUrl}
                      onChange={(e) => onRepoUrlChange(e.target.value)}
                      placeholder="https://github.com/owner/repo"
                      className="form-field flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={onLoadGitHub}
                      disabled={githubLoading}
                      className="btn btn-secondary shrink-0 h-12 px-6"
                    >
                      {githubLoading ? 'Loading...' : 'Load'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <span className="font-geometric text-label-sm text-muted">Language</span>
                  <div className="flex flex-wrap gap-1 rounded-2xl bg-[#2438B8]/[0.08] p-1">
                    {LANGUAGES.map(({ value, label }) => {
                      const selected = checkIn.language === value
                      return (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => onLanguageChange(value)}
                          className={`btn min-h-[44px] flex-1 basis-24 rounded-full px-3 whitespace-nowrap focus-visible:ring-offset-0 ${
                            selected ? 'glass-droplet' : 'btn-quiet text-[#172033]'
                          }`}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="font-geometric text-label-sm text-muted">Tone</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-2xl sm:rounded-full bg-[#2438B8]/[0.08] p-1">
                    {TONES.map((t) => {
                      const selected = checkIn.tone === t
                      return (
                        <button
                          key={t}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => onToneChange(t)}
                          className={`btn min-h-[44px] rounded-2xl sm:rounded-full px-2 whitespace-nowrap capitalize focus-visible:ring-offset-0 ${
                            selected ? 'glass-droplet' : 'btn-quiet text-[#172033]'
                          }`}
                        >
                          {t}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {githubError && (
                <div role="alert" className="p-4 rounded-2xl bg-recording-tint border border-recording/20 font-geometric text-body-md text-on-surface">
                  {githubError}
                </div>
              )}

              {github && (
                <div className="flex flex-col gap-4 border-t border-border/70 pt-4">
                  <div className="flex flex-col gap-0.5">
                    <p className="font-geometric text-title-sm text-on-surface">{github.repo}</p>
                    {github.description && <p className="font-geometric text-body-md text-muted">{github.description}</p>}
                  </div>

                  {github.readme_excerpt && (
                    <label className="flex items-start gap-3 p-3 rounded-2xl glass-input cursor-pointer">
                      <input type="checkbox" checked={includeReadme} onChange={(e) => onIncludeReadmeChange(e.target.checked)} className="mt-1 accent-primary" />
                      <div className="min-w-0 flex-1">
                        <span className="font-geometric text-title-sm text-on-surface">Use README as project context</span>
                        <p className="font-geometric text-body-md text-muted mt-1">README describes the project, not today's work. It won't be presented as something you did today.</p>
                      </div>
                    </label>
                  )}

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-geometric text-title-sm text-on-surface">Recent commits</p>
                      <span className="font-geometric text-body-md text-muted">{selectedCommitShas.length}/{MAX_GITHUB_SELECTIONS} selected</span>
                    </div>
                    {github.commits.length === 0 ? (
                      <p className="font-geometric text-body-md text-muted">No commits found for this repo.</p>
                    ) : (
                      <ul className="flex flex-col gap-2">
                        {github.commits.map((commit) => {
                          const checked = selectedCommitShas.includes(commit.sha)
                          const disabled = !checked && selectedCommitShas.length >= MAX_GITHUB_SELECTIONS
                          return (
                            <li key={commit.sha}>
                              <label className={`flex items-start gap-3 p-3 rounded-2xl glass-input ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
                                <input type="checkbox" checked={checked} disabled={disabled} onChange={() => onToggleCommit(commit.sha)} className="mt-1 accent-primary" />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-mono-sm bg-white/80 px-2 py-0.5 rounded-full text-on-surface">{commit.short_sha}</span>
                                    {commit.date && <span className="font-geometric text-body-md text-muted">{new Date(commit.date).toLocaleDateString()}</span>}
                                  </div>
                                  <p className="font-geometric text-body-md text-on-surface mt-1 break-words">{commit.message}</p>
                                </div>
                              </label>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                    <p className="font-geometric text-body-md text-muted">Select up to {MAX_GITHUB_SELECTIONS} commits. Commit messages are treated as untrusted data.</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="glass-surface sheet-enter w-full rounded-3xl p-6 sm:p-8 flex flex-col gap-5" aria-label="Editable transcript">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="checkin-transcript" className="font-geometric text-title-sm text-on-surface">Your voice note</label>
            <span className="font-geometric text-body-md text-muted tabular-nums">
              {checkIn.transcript.length} / {MAX_TRANSCRIPT_CHARS}
              {ready ? ' · Receipt #1' : ''}
            </span>
          </div>
          <textarea
            id="checkin-transcript"
            ref={transcriptRef}
            value={checkIn.transcript}
            onChange={(e) => onTranscriptChange(e.target.value)}
            placeholder="Record a voice update, or type what you built here."
            maxLength={MAX_TRANSCRIPT_CHARS}
            rows={6}
            className="form-field p-5 text-headline-md leading-relaxed resize-y"
          />

          <div className="flex flex-col sm:flex-row sm:justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={onGenerate}
              disabled={!ready || generating}
              className="btn btn-primary order-1 sm:order-2 w-full sm:w-auto h-12 px-8 text-title-sm disabled:text-[#2438B8]/85"
            >
              {generating ? 'Creating drafts...' : 'Create drafts'}
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_forward</span>
            </button>
            <button
              type="button"
              onClick={() => transcriptRef.current?.focus()}
              className="btn btn-secondary order-2 sm:order-1 w-full sm:w-auto h-12 px-6 text-title-sm whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">mic</span>
              Type or re-record
            </button>
          </div>

          {error && (
            <div role="alert" className="p-4 rounded-2xl bg-recording-tint border border-recording/20 font-geometric text-body-md text-on-surface">
              {error}
            </div>
          )}

          <p className="font-geometric text-body-md text-muted">
            Drafts stay unpublished. Every supported sentence links back to the receipts you select.
            {projectPicker ? <span className="block mt-1">Signed-in check-ins are saved to a project.</span> : null}
            {privacyNotice ? <span className="block mt-1">{privacyNotice}</span> : null}
          </p>
        </section>

        <section className="w-full flex flex-col gap-3" aria-label="Proof receipts">
          <div className="glass-surface rounded-3xl p-4 sm:p-6">
            <ProofPanel receipts={receipts} selectedNumber={receipts.length ? 1 : null} onSelect={() => {}} />
          </div>
        </section>
      </main>
    </AiryShell>
  )
}
