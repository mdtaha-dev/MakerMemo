import { useEffect, useState } from 'react'
import DraftEditor from './components/DraftEditor'
import NewCheckIn from './components/NewCheckIn'
import type {
  CheckIn,
  Draft,
  EvidenceInput,
  GenerateResponse,
  GitHubContext,
  Language,
  Receipt,
  Tone,
} from './types'

const NO_SUPPORTED_DRAFT_MESSAGE = "Couldn't create a supported draft. Try again or add detail"
const MAX_GITHUB_SELECTIONS = 5
// Matches MAX_EVIDENCE_TEXT_CHARS in backend/app/config.py.
const EVIDENCE_TEXT_MAX_CHARS = 2000

function clampText(text: string): string {
  if (text.length <= EVIDENCE_TEXT_MAX_CHARS) return text
  const snippet = text.slice(0, EVIDENCE_TEXT_MAX_CHARS - 1).trimEnd()
  const cut = snippet.lastIndexOf(' ')
  return (cut >= EVIDENCE_TEXT_MAX_CHARS - 80 ? snippet.slice(0, cut).trimEnd() : snippet) + '…'
}

function buildEvidenceAndReceipts(
  checkIn: CheckIn,
  github: GitHubContext | null,
  selectedCommitShas: string[],
  includeReadme: boolean,
): { evidence: EvidenceInput[]; receipts: Receipt[] } {
  const evidence: EvidenceInput[] = []
  const receipts: Receipt[] = []
  let number = 1

  const transcript = checkIn.transcript.trim()
  if (transcript) {
    evidence.push({ id: 'ev_1', type: 'transcript', text: transcript })
    receipts.push({
      id: 'ev_1',
      number: number++,
      kind: 'transcript',
      label: 'Voice memo',
      transcript,
      audioUrl: checkIn.audioUrl,
      durationSeconds: checkIn.durationSeconds,
    })
  }

  if (github) {
    const selected = github.commits.filter((c) => selectedCommitShas.includes(c.sha)).slice(0, MAX_GITHUB_SELECTIONS)
    selected.forEach((commit, i) => {
      const id = `gh_commit_${i + 1}`
      evidence.push({
        id,
        type: 'github_commit',
        text: clampText(`Commit ${commit.short_sha}: ${commit.message}`),
      })
      receipts.push({
        id,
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
    })

    if (includeReadme && github.readme_excerpt) {
      const id = 'gh_readme'
      const prefix = `README excerpt for ${github.repo} (project context, not today's work):\n`
      evidence.push({
        id,
        type: 'github_readme',
        text: clampText(prefix + github.readme_excerpt),
      })
      receipts.push({
        id,
        number: number++,
        kind: 'github_readme',
        label: 'README',
        repo: github.repo,
        excerpt: github.readme_excerpt,
        repoUrl: github.url,
      })
    }
  }

  return { evidence, receipts }
}

export default function App() {
  const [screen, setScreen] = useState<'check-in' | 'editor'>('check-in')
  const [checkIn, setCheckIn] = useState<CheckIn>({
    transcript: '',
    audioUrl: null,
    durationSeconds: null,
    language: 'english',
    tone: 'natural',
  })
  const [repoUrl, setRepoUrl] = useState('')
  const [github, setGithub] = useState<GitHubContext | null>(null)
  const [githubLoading, setGithubLoading] = useState(false)
  const [githubError, setGithubError] = useState<string | null>(null)
  const [selectedCommitShas, setSelectedCommitShas] = useState<string[]>([])
  const [includeReadme, setIncludeReadme] = useState(false)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [receipts, setReceipts] = useState<Receipt[]>([])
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

  const loadGitHub = async () => {
    const url = repoUrl.trim()
    if (!url) {
      setGithubError('Enter a public GitHub repo URL.')
      return
    }
    setGithubLoading(true)
    setGithubError(null)
    try {
      const resp = await fetch('/api/github/context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo_url: url }),
      })
      const payload = await resp.json().catch(() => null)
      if (!resp.ok) {
        const msg = payload && typeof payload.message === 'string' ? payload.message : 'Could not load the GitHub repo.'
        setGithubError(msg)
        setGithub(null)
        setSelectedCommitShas([])
        setIncludeReadme(false)
        return
      }
      setGithub(payload as GitHubContext)
      setSelectedCommitShas([])
      setIncludeReadme(false)
    } catch {
      setGithubError('Could not reach the server. Make sure the backend is running.')
    } finally {
      setGithubLoading(false)
    }
  }

  const toggleCommit = (sha: string) => {
    setSelectedCommitShas((prev) => {
      if (prev.includes(sha)) return prev.filter((s) => s !== sha)
      if (prev.length >= MAX_GITHUB_SELECTIONS) return prev
      return [...prev, sha]
    })
  }

  const createDrafts = async () => {
    const text = checkIn.transcript.trim()
    if (!text) {
      setDraftError('Record or enter a transcript before creating drafts.')
      return
    }
    const built = buildEvidenceAndReceipts(checkIn, github, selectedCommitShas, includeReadme)
    if (built.evidence.length === 0) {
      setDraftError('Add a transcript before creating drafts.')
      return
    }
    setGenerating(true)
    setDraftError(null)

    try {
      const resp = await fetch('/api/content/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evidence: built.evidence,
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
      setReceipts(built.receipts)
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
      receipts={receipts}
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
      repoUrl={repoUrl}
      onRepoUrlChange={setRepoUrl}
      onLoadGitHub={() => void loadGitHub()}
      github={github}
      githubLoading={githubLoading}
      githubError={githubError}
      selectedCommitShas={selectedCommitShas}
      onToggleCommit={toggleCommit}
      includeReadme={includeReadme}
      onIncludeReadmeChange={setIncludeReadme}
    />
  )
}
