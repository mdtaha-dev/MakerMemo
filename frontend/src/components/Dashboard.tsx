import { useEffect, useState } from 'react'
import type { CheckInSummary, ConfigResponse, Project } from '../types'
import { createProject, deleteCheckIn, deleteProject, listCheckIns, listProjects } from '../lib/api'

type Props = {
  config: ConfigResponse
  onNewCheckIn: () => void
  onOpenCheckIn: (id: string) => void
  onPreferences: () => void
  onSignOut: () => void
  onAuthExpired: () => void
}

export default function Dashboard({ config, onNewCheckIn, onOpenCheckIn, onPreferences, onSignOut, onAuthExpired }: Props) {
  const [projects, setProjects] = useState<Project[]>([])
  const [checkIns, setCheckIns] = useState<CheckInSummary[]>([])
  const [selectedProject, setSelectedProject] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = async (projectId: string | null = selectedProject) => {
    setLoading(true)
    setError(null)
    try {
      const [p, c] = await Promise.all([listProjects(config), listCheckIns(config, projectId)])
      setProjects(p)
      setCheckIns(c)
    } catch (e: any) {
      if (e?.code === 'invalid_token') { onAuthExpired(); return }
      setError(e instanceof Error ? e.message : 'Could not load history.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load(null) }, [config.supabase_url])

  const onCreateProject = async () => {
    const trimmed = name.trim()
    if (!trimmed) return
    try {
      const p = await createProject(config, { name: trimmed, description: '' })
      setName('')
      setProjects((prev) => [p, ...prev])
    } catch (e: any) {
      if (e?.code === 'invalid_token') { onAuthExpired(); return }
      setError(e instanceof Error ? e.message : 'Could not create project.')
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-surface border-b border-border px-4 sm:px-8 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <span className="font-headline text-headline-md text-on-surface">MakerMemo</span>
          <span className="font-body text-body-md text-muted">Dashboard</span>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={onPreferences} className="font-label text-label-lg text-primary underline underline-offset-4">Preferences</button>
          <button type="button" onClick={onSignOut} className="font-label text-label-lg text-muted underline underline-offset-4">Sign out</button>
        </div>
      </header>
      <main className="max-w-6xl mx-auto p-4 sm:p-8 grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
        <aside className="bg-surface border border-border rounded p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-headline-md text-on-surface">Projects</h2>
          </div>
          <button type="button" onClick={() => { setSelectedProject(null); void load(null) }} className={`text-left px-3 py-2 rounded border font-body text-body-md ${selectedProject === null ? 'bg-background border-border-strong text-on-surface' : 'border-transparent text-muted hover:bg-background'}`}>All check-ins</button>
          <div className="flex flex-col gap-1">
            {projects.map((p) => (
              <div key={p.id} className={`flex items-center gap-2 px-3 py-2 rounded border ${selectedProject === p.id ? 'bg-background border-border-strong' : 'border-transparent hover:bg-background'}`}>
                <button type="button" onClick={() => { setSelectedProject(p.id); void load(p.id) }} className="flex-1 text-left font-body text-body-md text-on-surface truncate">{p.name}</button>
                <button type="button" aria-label={`Delete ${p.name}`} onClick={async () => { try { await deleteProject(config, p.id); if (selectedProject === p.id) setSelectedProject(null); await load(selectedProject === p.id ? null : selectedProject) } catch (e: any) { if (e?.code === 'invalid_token') onAuthExpired(); } }} className="text-muted hover:text-recording">×</button>
              </div>
            ))}
          </div>
          <div className="flex gap-2 pt-2 border-t border-border">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New project" className="flex-1 min-w-0 rounded bg-background border border-border px-3 py-2 font-body text-body-md" />
            <button type="button" onClick={onCreateProject} className="px-3 py-2 rounded bg-surface border border-border font-label text-label-lg">Add</button>
          </div>
        </aside>
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-display-md-mobile sm:text-display-md text-on-background">Your check-ins</h1>
              <p className="font-body text-body-md text-muted">Open a saved check-in to see drafts and receipts.</p>
            </div>
            <button type="button" onClick={onNewCheckIn} className="px-4 py-2.5 rounded bg-primary text-on-primary font-label text-label-lg">New check-in</button>
          </div>
          {error && <div role="alert" className="p-3 rounded bg-recording-tint border border-border font-body text-body-md">{error}</div>}
          {loading ? <p className="font-body text-body-md text-muted">Loading...</p> : checkIns.length === 0 ? (
            <div className="bg-surface border border-border rounded p-6 font-body text-body-md text-muted">No saved check-ins yet.</div>
          ) : (
            <ul className="flex flex-col gap-3">
              {checkIns.map((c) => (
                <li key={c.id} className="bg-surface border border-border rounded p-4 flex items-start justify-between gap-4">
                  <button type="button" onClick={() => onOpenCheckIn(c.id)} className="text-left min-w-0 flex-1">
                    <p className="font-title text-title-sm text-on-surface truncate">{c.transcript.slice(0, 60) || 'Untitled check-in'}</p>
                    <p className="font-body text-body-md text-muted mt-1 line-clamp-2">{c.transcript}</p>
                    <p className="font-label text-label-sm text-muted mt-2">{new Date(c.created_at || '').toLocaleString()} · {c.draft_platforms.join(', ') || 'no drafts'}</p>
                  </button>
                  <button type="button" onClick={async () => { try { await deleteCheckIn(config, c.id); await load() } catch (e: any) { if (e?.code === 'invalid_token') onAuthExpired(); } }} className="font-label text-label-lg text-recording">Delete</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
