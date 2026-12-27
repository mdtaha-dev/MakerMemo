import { useRef, useState } from 'react'
import AiryShell from './AiryShell'
import Dock, { type DockProps } from './Dock'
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
  dockProps?: DockProps
}

const TONES: Tone[] = ['natural', 'professional', 'casual', 'technical']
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
  dockProps,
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
      <div className="flex flex-wrap items-center justify-end gap-2 mb-6">
        {hasDrafts && onBackToEditor ? (
          <button type="button" onClick={onBackToEditor} className="glass-pill px-4 py-2 rounded-full font-geometric text-label-lg text-on-surface">
            Back to draft editor
          </button>
        ) : null}
        {authAction}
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
            className="w-full flex items-center justify-between text-left"
          >
            <span className="font-geometric text-headline-md text-on-surface">Check-in options</span>
            <span className={`material-symbols-outlined text-[22px] text-muted transition-transform duration-150 ${optionsOpen ? '' : 'rotate-180'}`} aria-hidden="true">expand_less</span>
          </button>

          {optionsOpen && (
            <div id="checkin-options" className="flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                {projectPicker ? (
                  <div className="[&>label]:font-geometric [&>label]:text-label-sm [&>label]:text-muted [&>select]:glass-input [&>select]:w-full [&>select]:rounded-2xl [&>select]:border-0 [&>select]:px-4 [&>select]:py-3 [&>select]:font-geometric [&>select]:text-body-md [&>select]:text-on-surface">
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
                      className="glass-input flex-1 min-w-0 rounded-2xl border-0 px-4 py-3 font-geometric text-body-md text-on-surface placeholder:text-muted/70 focus:ring-2 focus:ring-primary"
                    />
                    <button
                      type="button"
                      onClick={onLoadGitHub}
                      disabled={githubLoading}
                     className="shrink-0 px-6 py-3 rounded-full font-medium bg-[#2438B8]/10 text-[#2438B8] hover:bg-[#2438B8]/20 disabled:opacity-50"
                    >
                      {githubLoading ? 'Loading...' : 'Load'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div className="flex flex-col gap-1.5">
                  <span className="font-geometric text-label-sm text-muted">Language</span>
                  <div className="flex items-center gap-2">
                    {(['english', 'hinglish'] as Language[]).map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => onLanguageChange(l)}
                        className={`flex-1 py-2.5 px-4 rounded-full font-geometric text-label-lg ${checkIn.language === l ? 'bg-primary text-on-primary shadow-sm' : 'glass-input text-on-surface'}`}
                      >
                        {l === 'english' ? 'English' : 'Hinglish'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="font-geometric text-label-sm text-muted">Tone</span>
                  <div className="grid grid-cols-4 gap-2">
                    {TONES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => onToneChange(t)}
                        className={`py-2.5 px-2 rounded-full font-geometric text-label-lg capitalize ${checkIn.tone === t ? 'bg-primary text-on-primary shadow-sm' : 'glass-input text-on-surface'}`}
                      >
                        {t}
                      </button>
                    ))}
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
            className="glass-input w-full rounded-2xl border-0 p-5 font-geometric text-headline-md text-on-surface leading-relaxed resize-y placeholder:text-muted/70 focus:ring-2 focus:ring-primary"
          />

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <button
              type="button"
              onClick={() => transcriptRef.current?.focus()}
              className="glass-pill py-3.5 px-6 rounded-full inline-flex items-center justify-center gap-2 font-geometric text-title-sm text-on-surface"
            >
              <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">mic</span>
              Type or re-record
            </button>
            <button
              type="button"
              onClick={onGenerate}
              disabled={!ready || generating}
              className="py-3.5 px-8 rounded-full bg-primary text-on-primary inline-flex items-center justify-center gap-2 font-geometric text-title-sm shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {generating ? 'Creating drafts...' : 'Create drafts'}
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_forward</span>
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
          <h2 className="font-geometric text-title-sm text-on-surface px-1">Proof</h2>
          <div className="glass-surface rounded-3xl p-4 sm:p-6">
            <ProofPanel receipts={receipts} selectedNumber={receipts.length ? 1 : null} onSelect={() => {}} />
          </div>
        </section>
      </main>

      {dockProps ? <Dock {...dockProps} /> : null}
    </AiryShell>
  )
}
