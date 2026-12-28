import { useEffect, useState } from 'react'
import AuthPanel from './components/AuthPanel'
import Dashboard from './components/Dashboard'
import DraftEditor from './components/DraftEditor'
import NewCheckIn from './components/NewCheckIn'
import Preferences from './components/Preferences'
import OpeningSequence from './components/OpeningSequence'
import CreatingDrafts from './components/CreatingDrafts'
import Dropdown from './components/Dropdown'
import Dock, { type DockItem } from './components/Dock'
import ScreenTransition from './components/ScreenTransition'
import { installSoundUnlock, playSound } from './lib/sound'
import {
  fetchSpokenReply,
  isSpokenRepliesEnabled,
  playSpokenAudio,
  setSpokenRepliesEnabled,
  stopSpokenReply,
  type SpokenReplyState,
} from './lib/spokenReply'
import {
  clearSession,
  createDraftRevision,
  createProject,
  getCheckIn,
  getConfig,
  getMe,
  getValidAccessToken,
  listProjects,
  loadSession,
  saveCheckIn,
  supabaseSignOut,
  updateDraft,
  type AuthSession,
  type SaveCheckInPayload,
} from './lib/api'
import type {
  CheckIn,
  CheckInDetail,
  ConfigResponse,
  Draft,
  EvidenceInput,
  GenerateResponse,
  GitHubContext,
  Language,
  Profile,
  Project,
  Receipt,
  SpeakKey,
  Tone,
} from './types'

const NO_SUPPORTED_DRAFT_MESSAGE = "Couldn't create a supported draft. Try again or add detail"
const MAX_GITHUB_SELECTIONS = 5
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
): { evidence: EvidenceInput[]; receipts: Receipt[]; saveEvidence: SaveCheckInPayload['evidence'] } {
  const evidence: EvidenceInput[] = []
  const receipts: Receipt[] = []
  const saveEvidence: SaveCheckInPayload['evidence'] = []
  let number = 1

  const transcript = checkIn.transcript.trim()
  if (transcript) {
    evidence.push({ id: 'ev_1', type: 'transcript', text: transcript })
    receipts.push({ id: 'ev_1', number: number++, kind: 'transcript', label: 'Voice memo', transcript, audioUrl: checkIn.audioUrl, durationSeconds: checkIn.durationSeconds })
    saveEvidence.push({ ref: 'ev_1', type: 'transcript', text: transcript, source_url: null, storage_path: null, meta: { duration_seconds: checkIn.durationSeconds } })
  }

  if (github) {
    for (const commit of github.commits.filter((c) => selectedCommitShas.includes(c.sha)).slice(0, MAX_GITHUB_SELECTIONS)) {
      const id = `gh_commit_${commit.short_sha}`
      const text = clampText(`Commit ${commit.short_sha} in ${github.repo}: ${commit.message}`)
      evidence.push({ id, type: 'github_commit', text })
      receipts.push({ id, number: number++, kind: 'github_commit', label: 'GitHub commit', shortSha: commit.short_sha, message: commit.message, date: commit.date, author: commit.author, htmlUrl: commit.html_url, repo: github.repo })
      saveEvidence.push({ ref: id, type: 'github_commit', text: commit.message, source_url: commit.html_url, storage_path: null, meta: { repo: github.repo, sha: commit.sha, short_sha: commit.short_sha, date: commit.date, author: commit.author } })
    }
    if (includeReadme && github.readme_excerpt) {
      const text = clampText(`README excerpt for ${github.repo} (project context, not today's work): ${github.readme_excerpt}`)
      evidence.push({ id: 'gh_readme', type: 'github_readme', text })
      receipts.push({ id: 'gh_readme', number: number++, kind: 'github_readme', label: 'README', repo: github.repo, excerpt: github.readme_excerpt, repoUrl: github.url })
      saveEvidence.push({ ref: 'gh_readme', type: 'github_readme', text: github.readme_excerpt, source_url: github.url, storage_path: null, meta: { repo: github.repo } })
    }
  }

  return { evidence, receipts, saveEvidence }
}

function receiptsFromSaved(detail: CheckInDetail): Receipt[] {
  return detail.evidence.map((e, i) => {
    const number = i + 1
    if (e.type === 'github_commit') {
      return { id: e.ref, number, kind: 'github_commit' as const, label: 'GitHub commit', shortSha: String(e.meta.short_sha || e.ref.replace('gh_commit_', '')), message: e.text, date: typeof e.meta.date === 'string' ? e.meta.date : null, author: typeof e.meta.author === 'string' ? e.meta.author : null, htmlUrl: e.source_url || '#', repo: String(e.meta.repo || '') }
    }
    if (e.type === 'github_readme') {
      return { id: e.ref, number, kind: 'github_readme' as const, label: 'README', repo: String(e.meta.repo || ''), excerpt: e.text, repoUrl: e.source_url || '#' }
    }
    return { id: e.ref, number, kind: 'transcript' as const, label: 'Voice memo', transcript: e.text, audioUrl: null, durationSeconds: typeof e.meta.duration_seconds === 'number' ? e.meta.duration_seconds : null }
  })
}

type Screen = 'new-checkin' | 'drafts' | 'dashboard' | 'preferences' | 'auth'

export default function App() {
  const [screen, setScreen] = useState<Screen>('new-checkin')
  const [showOpening, setShowOpening] = useState(true)
  const [config, setConfig] = useState<ConfigResponse | null>(null)
  const [hasSession, setHasSession] = useState<boolean>(() => !!loadSession())
  const [profile, setProfile] = useState<Profile | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState<string>('')

  const [checkIn, setCheckIn] = useState<CheckIn>({ transcript: '', audioUrl: null, durationSeconds: null, language: 'english', tone: 'natural' })
  const [repoUrl, setRepoUrl] = useState('')
  const [github, setGithub] = useState<GitHubContext | null>(null)
  const [githubLoading, setGithubLoading] = useState(false)
  const [githubError, setGithubError] = useState<string | null>(null)
  const [selectedCommitShas, setSelectedCommitShas] = useState<string[]>([])
  const [includeReadme, setIncludeReadme] = useState(false)

  const [drafts, setDrafts] = useState<Draft[]>([])
  const [receipts, setReceipts] = useState<Receipt[]>([])
  // Bumped only when a new check-in's drafts are generated or loaded from history.
  // In-place draft edits/revisions keep the editor mounted so undo state survives.
  const [editorSession, setEditorSession] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<string | null>(null)
  const [saveNotice, setSaveNotice] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [pendingSave, setPendingSave] = useState<SaveCheckInPayload | null>(null)
  const [spokenEnabled, setSpokenEnabled] = useState<boolean>(() => isSpokenRepliesEnabled())
  const [spokenReply, setSpokenReply] = useState<SpokenReplyState | null>(null)

  const triggerSpokenReply = async (key: SpeakKey, language: Language) => {
    if (!isSpokenRepliesEnabled()) return
    const resp = await fetchSpokenReply(key, language)
    if (!resp || !isSpokenRepliesEnabled()) return
    const outcome = await playSpokenAudio(resp.audio, resp.content_type)
    setSpokenReply({
      key,
      language,
      message: resp.message,
      audio: resp.audio,
      contentType: resp.content_type,
      autoplayBlocked: outcome === 'blocked',
    })
  }

  const handleToggleSpoken = (next: boolean) => {
    setSpokenRepliesEnabled(next)
    setSpokenEnabled(next)
    if (!next) {
      stopSpokenReply()
      setSpokenReply(null)
    }
  }

  const handlePlaySpoken = () => {
    if (!spokenReply || !spokenEnabled) return
    void playSpokenAudio(spokenReply.audio, spokenReply.contentType).then((outcome) => {
      setSpokenReply((cur) => (cur ? { ...cur, autoplayBlocked: outcome === 'blocked' } : cur))
    })
  }

  useEffect(() => { getConfig().then(setConfig).catch(() => setConfig({ supabase_url: null, supabase_publishable_key: null, supabase_enabled: false })) }, [])
  useEffect(() => installSoundUnlock(), [])

  const authEnabled = !!config?.supabase_enabled && !!config.supabase_url && !!config.supabase_publishable_key

  const handleAuthExpired = () => {
    clearSession()
    setHasSession(false)
    setProfile(null)
    setProjects([])
    setSelectedProjectId('')
    setSaveError("Your session expired. Sign in again to save. Your draft is still here.")
    setScreen('new-checkin')
  }

  useEffect(() => {
    if (!config || !authEnabled || !hasSession) return
    void (async () => {
      const token = await getValidAccessToken(config)
      if (!token) { handleAuthExpired(); return }
      try {
        const [p, projs] = await Promise.all([getMe(config), listProjects(config)])
        setProfile(p)
        setProjects(projs)
        setSelectedProjectId((cur) => cur || projs[0]?.id || '')
        setCheckIn((prev) => (prev.transcript ? prev : { ...prev, language: p.language, tone: p.tone }))
      } catch (e: any) {
        if (e?.code === 'invalid_token' || e?.status === 401) handleAuthExpired()
      }
    })()
  }, [config, authEnabled, hasSession])

  const onSignedIn = async () => {
    setHasSession(true)
    setScreen('dashboard')
  }

  const onSignOut = async () => {
    if (config?.supabase_url && config?.supabase_publishable_key) {
      await supabaseSignOut(config.supabase_url, config.supabase_publishable_key)
    } else {
      clearSession()
    }
    setHasSession(false)
    setProfile(null)
    setProjects([])
    setSelectedProjectId('')
    setScreen('new-checkin')
  }

  const resetCheckIn = () => {
    setCheckIn({ transcript: '', audioUrl: null, durationSeconds: null, language: profile?.language || 'english', tone: profile?.tone || 'natural' })
    setRepoUrl(''); setGithub(null); setGithubError(null); setSelectedCommitShas([]); setIncludeReadme(false)
    setDrafts([]); setReceipts([]); setMessage(null); setGenerateError(null); setSaveNotice(null); setSaveError(null); setPendingSave(null)
    stopSpokenReply(); setSpokenReply(null)
    setScreen('new-checkin')
  }

  const ensureProject = async (): Promise<string | null> => {
    if (!config) return null
    if (selectedProjectId) return selectedProjectId
    const existing = await listProjects(config)
    if (existing.length > 0) {
      setProjects(existing)
      setSelectedProjectId(existing[0].id)
      return existing[0].id
    }
    const created = await createProject(config, { name: 'My project', description: '' })
    setProjects([created])
    setSelectedProjectId(created.id)
    return created.id
  }

  const handleLoadGitHub = async () => {
    const url = repoUrl.trim()
    if (!url) { setGithubError('Paste a public GitHub repo URL.'); return }
    setGithubLoading(true); setGithubError(null)
    try {
      const res = await fetch('/api/github/context', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ repo_url: url }) })
      const body = await res.json()
      if (!res.ok) { setGithub(null); setGithubError(body?.message ?? 'Could not load that GitHub repo.'); return }
      const ctx = body as GitHubContext
      setGithub(ctx); setSelectedCommitShas([]); setIncludeReadme(false)
      if (!ctx.commits.length && !ctx.readme_excerpt) setGithubError('This repo has no commits or README to use as proof.')
    } catch { setGithub(null); setGithubError('Could not reach the server. Try again.') }
    finally { setGithubLoading(false) }
  }

  const toggleCommit = (sha: string) => {
    setSelectedCommitShas((prev) => prev.includes(sha) ? prev.filter((s) => s !== sha) : prev.length >= MAX_GITHUB_SELECTIONS ? prev : [...prev, sha])
  }

  const doSave = async (payload: SaveCheckInPayload) => {
    if (!config) return
    try {
      const saved = await saveCheckIn(config, payload)
      const byPlatform = new Map(saved.drafts.map((d) => [d.platform, d.id]))
      setDrafts((prev) => prev.map((d) => ({ ...d, id: byPlatform.get(d.platform) || d.id })))
      setSaveNotice('Saved to your history.')
      setSaveError(null)
      setPendingSave(null)
    } catch (e: any) {
      if (e?.code === 'invalid_token' || e?.status === 401) {
        handleAuthExpired()
        return
      }
      setSaveError("Couldn't save. Your draft is still here.")
      setPendingSave(payload)
    }
  }

  const handleGenerate = async () => {
    const { evidence, receipts: nextReceipts, saveEvidence } = buildEvidenceAndReceipts(checkIn, github, selectedCommitShas, includeReadme)
    if (evidence.length === 0) { setGenerateError('Add a transcript or select GitHub proof before creating drafts.'); void playSound('error'); return }
    setGenerating(true); setGenerateError(null); setSaveNotice(null); setSaveError(null); setPendingSave(null)
    try {
      const activeProjectName =
        projects.find((p) => p.id === selectedProjectId)?.name ||
        github?.repo?.split('/').pop() ||
        null
      const res = await fetch('/api/content/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evidence,
          platforms: ['linkedin', 'x'],
          language: checkIn.language,
          tone: checkIn.tone,
          project_name: activeProjectName,
        }),
      })
      const body = await res.json()
      if (!res.ok) { setGenerateError(body?.message ?? 'Could not create drafts. Try again.'); void playSound('error'); return }
      const data = body as GenerateResponse
      if (!data.drafts.length) { setGenerateError(data.message ?? NO_SUPPORTED_DRAFT_MESSAGE); void playSound('error'); return }
      setDrafts(data.drafts)
      setReceipts(nextReceipts)
      setMessage(data.message)
      setEditorSession((n) => n + 1)
      setScreen('drafts')
      const hasMissing = data.drafts.some((d) => d.missing_information.length > 0)
      const speakKey: SpeakKey = hasMissing ? 'drafts_ready_missing_info' : 'drafts_ready'
      void playSound('draftsReady').then(() => triggerSpokenReply(speakKey, checkIn.language))

      if (config && authEnabled && hasSession) {
        try {
          const projectId = await ensureProject()
          if (!projectId) throw new Error('No project')
          const payload: SaveCheckInPayload = { project_id: projectId, transcript: checkIn.transcript.trim(), evidence: saveEvidence, drafts: data.drafts }
          await doSave(payload)
        } catch (e: any) {
          if (e?.code === 'invalid_token' || e?.status === 401) { handleAuthExpired(); return }
          setSaveError("Couldn't save. Your draft is still here.")
          // keep payload for retry if we have a project
          if (selectedProjectId) {
            setPendingSave({ project_id: selectedProjectId, transcript: checkIn.transcript.trim(), evidence: saveEvidence, drafts: data.drafts })
          }
        }
      }
    } catch { setGenerateError('Could not reach the server. Try again.'); void playSound('error') }
    finally { setGenerating(false) }
  }

  const retrySave = async () => {
    if (!pendingSave || !config) return
    setSaveError(null)
    await doSave(pendingSave)
  }

  const handleDraftChange = async (draft: Draft, opts?: { revision?: boolean }) => {
    setDrafts((prev) => prev.map((d) => (d.platform === draft.platform ? draft : d)))
    if (!config || !hasSession) return
    try {
      if (opts?.revision && draft.check_in_id) {
        const saved = await createDraftRevision(config, draft.check_in_id, draft)
        setDrafts((prev) => prev.map((d) => (d.platform === draft.platform ? { ...d, id: saved.id, check_in_id: saved.check_in_id } : d)))
      } else if (draft.id) {
        await updateDraft(config, draft.id, draft)
      }
    } catch (e: any) {
      if (e?.code === 'invalid_token' || e?.status === 401) handleAuthExpired()
      // keep local draft on screen
    }
  }

  const openSavedCheckIn = async (id: string) => {
    if (!config || !hasSession) return
    try {
      const detail = await getCheckIn(config, id)
      setCheckIn({ transcript: detail.transcript, audioUrl: null, durationSeconds: null, language: detail.language, tone: detail.tone })
      setDrafts(detail.drafts.map((d) => ({ ...d })))
      setReceipts(receiptsFromSaved(detail))
      setMessage(null); setGenerateError(null); setSaveError(null); setPendingSave(null)
      setEditorSession((n) => n + 1)
      setSaveNotice('Opened from history.')
      stopSpokenReply(); setSpokenReply(null)
      setScreen('drafts')
    } catch (e: any) {
      if (e?.code === 'invalid_token' || e?.status === 401) { handleAuthExpired(); return }
      setGenerateError('Could not open that check-in.')
      setScreen('dashboard')
    }
  }

  const opening = showOpening ? <OpeningSequence onDone={() => setShowOpening(false)} /> : null
  const dockProps = {
    onNew: resetCheckIn,
    onHistory: () => { if (hasSession) setScreen('dashboard'); else if (authEnabled) setScreen('auth') },
    onPreferences: () => { if (hasSession) setScreen('preferences'); else if (authEnabled) setScreen('auth') },
    showHistory: hasSession || authEnabled,
    showPreferences: hasSession || authEnabled,
  }

  const screenKey = generating && screen === 'new-checkin' ? 'creating-drafts' : screen
  const dockActive: DockItem = screen === 'dashboard' ? 'history' : screen === 'preferences' ? 'preferences' : 'new'
  let view
  if (screen === 'auth' && authEnabled) {
    view = <AuthPanel supabaseUrl={config!.supabase_url!} anonKey={config!.supabase_publishable_key!} onSignedIn={() => void onSignedIn()} onClose={() => setScreen('new-checkin')} />
  } else if (screen === 'dashboard' && config && hasSession) {
    view = <Dashboard config={config} onNewCheckIn={resetCheckIn} onOpenCheckIn={(id) => void openSavedCheckIn(id)} onPreferences={() => setScreen('preferences')} onSignOut={() => void onSignOut()} onAuthExpired={handleAuthExpired} />
  } else if (screen === 'preferences' && config && hasSession) {
    view = <Preferences config={config} onBack={() => setScreen('dashboard')} onSignOut={() => void onSignOut()} onSaved={(p) => { setProfile(p); setScreen('dashboard') }} onAuthExpired={handleAuthExpired} />
  } else if (generating && screen === 'new-checkin') {
    view = <CreatingDrafts />
  } else if (screen === 'drafts') {
    view = (
      <DraftEditor
        key={editorSession}
        checkIn={checkIn}
        drafts={drafts}
        receipts={receipts}
        message={message}
        onNewCheckIn={resetCheckIn}
        onDraftChange={handleDraftChange}
        topRight={hasSession ? <button type="button" onClick={() => setScreen('dashboard')} className="btn btn-secondary px-4">Dashboard</button> : authEnabled ? <button type="button" onClick={() => setScreen('auth')} className="btn btn-secondary px-4">Sign in</button> : undefined}
        saveNotice={saveNotice}
        saveError={saveError}
        onRetrySave={pendingSave && hasSession ? () => void retrySave() : undefined}
        spokenReply={spokenReply}
        spokenEnabled={spokenEnabled}
        onToggleSpoken={handleToggleSpoken}
        onPlaySpoken={handlePlaySpoken}
        onTriggerSpokenReply={(k, l) => void triggerSpokenReply(k, l)}
        projectName={projects.find((p) => p.id === selectedProjectId)?.name || github?.repo?.split('/').pop() || null}
        onAnswerQuestions={() => setScreen('new-checkin')}
      />
    )
  }

  const projectPicker = authEnabled && hasSession ? (
    <div className="flex flex-col gap-1.5 min-w-0 w-full lg:flex-1">
      <label htmlFor="project-picker" className="font-label text-label-sm text-muted">Project</label>
      <Dropdown
        id="project-picker"
        value={selectedProjectId}
        onChange={setSelectedProjectId}
        placeholder="Select a project"
        options={projects.map((p) => ({ value: p.id, label: p.name }))}
      />
    </div>
  ) : null

  const currentView = view ?? (
    <NewCheckIn
      checkIn={checkIn}
      onTranscriptChange={(t) => setCheckIn((p) => ({ ...p, transcript: t }))}
      onAudioReady={(url, d) => setCheckIn((p) => ({ ...p, audioUrl: url, durationSeconds: d }))}
      onLanguageChange={(l) => setCheckIn((p) => ({ ...p, language: l }))}
      onToneChange={(t) => setCheckIn((p) => ({ ...p, tone: t }))}
      onGenerate={handleGenerate}
      generating={generating}
      error={generateError}
      onBackToEditor={drafts.length ? () => setScreen('drafts') : undefined}
      hasDrafts={drafts.length > 0}
      repoUrl={repoUrl}
      onRepoUrlChange={setRepoUrl}
      onLoadGitHub={handleLoadGitHub}
      github={github}
      githubLoading={githubLoading}
      githubError={githubError}
      selectedCommitShas={selectedCommitShas}
      onToggleCommit={toggleCommit}
      includeReadme={includeReadme}
      onIncludeReadmeChange={setIncludeReadme}
      authAction={hasSession ? <button type="button" onClick={() => setScreen('dashboard')} className="btn btn-secondary px-4">Dashboard</button> : authEnabled ? <button type="button" onClick={() => setScreen('auth')} className="btn btn-secondary px-4">Sign in</button> : undefined}
      privacyNotice={authEnabled ? 'Audio is not stored. Spoken replies use Sarvam Bulbul with preset text (no free text sent). Sign in to save check-ins and drafts.' : 'Audio is not stored. Spoken replies use Sarvam Bulbul with preset text (no free text sent). Drafts stay in this browser until you refresh.'}
      projectPicker={projectPicker}
    />
  )

  return (
    <>
      {opening}
      <ScreenTransition screenKey={screenKey}>{currentView}</ScreenTransition>
      {screen !== 'auth' && <Dock {...dockProps} active={dockActive} />}
    </>
  )
}
