import { useRef } from 'react'
import Header from './Header'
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
const MAX_GITHUB_SELECTIONS = 5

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
    <div className="min-h-screen flex flex-col">
      <Header
        section="New check-in"
        right={
          <div className="flex items-center gap-3">
            {hasDrafts && onBackToEditor ? (
              <button
                type="button"
                onClick={onBackToEditor}
                className="font-label text-label-lg text-primary underline underline-offset-4 hover:opacity-80"
              >
                Back to draft editor
              </button>
            ) : null}
            {authAction}
          </div>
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

              <div className="flex flex-col lg:flex-row lg:items-end gap-3 sm:gap-4 pt-3 border-t border-border">
                {projectPicker}
                {/* Two equal columns on mobile; lg:contents puts Language and Tone directly in the desktop row. */}
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:contents">
                  <div className="flex flex-col gap-1.5 min-w-0 lg:w-32 lg:shrink-0">
                    <label htmlFor="draft-language" className="font-label text-label-sm text-muted">
                      Language
                    </label>
                    <select
                      id="draft-language"
                      value={checkIn.language}
                      onChange={(e) => onLanguageChange(e.target.value as Language)}
                      className="w-full h-10 rounded bg-background border border-border text-on-surface font-label text-label-lg px-3"
                    >
                      <option value="english">English</option>
                      <option value="hinglish">Hinglish</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5 min-w-0 lg:w-32 lg:shrink-0">
                    <label htmlFor="draft-tone" className="font-label text-label-sm text-muted">
                      Tone
                    </label>
                    <select
                      id="draft-tone"
                      value={checkIn.tone}
                      onChange={(e) => onToneChange(e.target.value as Tone)}
                      className="w-full h-10 rounded bg-background border border-border text-on-surface font-label text-label-lg px-3 capitalize"
                    >
                      {TONES.map((tone) => (
                        <option key={tone} value={tone}>{tone}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onGenerate}
                  disabled={!ready || generating}
                  className="w-full lg:w-auto lg:shrink-0 lg:ml-auto h-10 inline-flex items-center justify-center gap-2 px-5 rounded bg-primary text-on-primary font-label text-label-lg hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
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
                Drafts stay unpublished. Every supported sentence links back to the receipts you select.
                {projectPicker ? <span className="block mt-1">Signed-in check-ins are saved to a project.</span> : null}
                {privacyNotice ? <span className="block mt-1">{privacyNotice}</span> : null}
              </p>
            </section>

            <section className="bg-surface border border-border rounded p-4 sm:p-7 flex flex-col gap-4" aria-label="Public GitHub repo">
              <div className="flex flex-col gap-1 pb-3.5 border-b border-border">
                <h2 className="font-headline text-headline-md text-on-surface">Public GitHub repo (optional)</h2>
                <p className="font-body text-body-md text-muted">Add commits or a README excerpt as proof. Nothing is selected by default.</p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <label htmlFor="repo-url" className="sr-only">Public GitHub repo URL</label>
                <input
                  id="repo-url"
                  type="url"
                  value={repoUrl}
                  onChange={(e) => onRepoUrlChange(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="flex-1 min-w-0 rounded bg-background border border-border text-on-surface font-body text-body-md px-3 py-2"
                />
                <button
                  type="button"
                  onClick={onLoadGitHub}
                  disabled={githubLoading}
                  className="inline-flex items-center justify-center px-4 py-2 rounded bg-surface text-on-surface border border-border font-label text-label-lg hover:bg-background disabled:opacity-50"
                >
                  {githubLoading ? 'Loading...' : 'Load repo'}
                </button>
              </div>

              {githubError && (
                <div role="alert" className="p-3 rounded bg-recording-tint border border-border font-body text-body-md text-on-surface">
                  {githubError}
                </div>
              )}

              {github && (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-0.5">
                    <p className="font-title text-title-sm text-on-surface">{github.repo}</p>
                    {github.description && <p className="font-body text-body-md text-muted">{github.description}</p>}
                  </div>

                  {github.readme_excerpt && (
                    <label className="flex items-start gap-3 p-3 rounded bg-background border border-border cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeReadme}
                        onChange={(e) => onIncludeReadmeChange(e.target.checked)}
                        className="mt-1"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="font-title text-title-sm text-on-surface">Use README as project context</span>
                        <p className="font-body text-body-md text-muted mt-1">README describes the project, not today's work. It won't be presented as something you did today.</p>
                      </div>
                    </label>
                  )}

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-title text-title-sm text-on-surface">Recent commits</p>
                      <span className="font-body text-body-md text-muted">{selectedCommitShas.length}/{MAX_GITHUB_SELECTIONS} selected</span>
                    </div>
                    {github.commits.length === 0 ? (
                      <p className="font-body text-body-md text-muted">No commits found for this repo.</p>
                    ) : (
                      <ul className="flex flex-col gap-2">
                        {github.commits.map((commit) => {
                          const checked = selectedCommitShas.includes(commit.sha)
                          const disabled = !checked && selectedCommitShas.length >= MAX_GITHUB_SELECTIONS
                          return (
                            <li key={commit.sha}>
                              <label className={`flex items-start gap-3 p-3 rounded border border-border ${disabled ? 'opacity-60' : 'cursor-pointer bg-background'}`}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={disabled}
                                  onChange={() => onToggleCommit(commit.sha)}
                                  className="mt-1"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-[12px] bg-surface border border-border px-1.5 py-0.5 rounded">{commit.short_sha}</span>
                                    {commit.date && <span className="font-body text-body-md text-muted">{new Date(commit.date).toLocaleDateString()}</span>}
                                  </div>
                                  <p className="font-body text-body-md text-on-surface mt-1 break-words">{commit.message}</p>
                                </div>
                              </label>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                    <p className="font-body text-body-md text-muted">Select up to {MAX_GITHUB_SELECTIONS} commits. Commit messages are treated as untrusted data.</p>
                  </div>
                </div>
              )}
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
