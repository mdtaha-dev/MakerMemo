import { useEffect, useState } from 'react'
import AiryShell from './AiryShell'
import Dock, { type DockProps } from './Dock'
import type { CheckInSummary, ConfigResponse, Project } from '../types'
import { createProject, deleteCheckIn, deleteProject, listCheckIns, listProjects } from '../lib/api'

type Props = {
  config: ConfigResponse
  onNewCheckIn: () => void
  onOpenCheckIn: (id: string) => void
  onPreferences: () => void
  onSignOut: () => void
  onAuthExpired: () => void
  dockProps?: DockProps
}

export default function Dashboard({ config, onNewCheckIn, onOpenCheckIn, onPreferences, onSignOut, onAuthExpired, dockProps }: Props) {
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
    <AiryShell>
      <main className="max-w-4xl mx-auto flex flex-col gap-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-geometric text-display-md-mobile sm:text-display-md text-on-surface">History</h1>
          <button type="button" onClick={onSignOut} className="glass-pill px-4 py-2 rounded-full font-geometric text-label-lg text-on-surface">Sign out</button>
        </div>

        <section className="glass-surface rounded-3xl p-6 sm:p-7 flex flex-col gap-4" aria-label="Projects">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-geometric text-headline-md text-on-surface">Projects</h2>
            <button
              type="button"
              onClick={() => { setSelectedProject(null); void load(null) }}
              className={`py-2 px-5 rounded-full font-geometric text-label-lg ${selectedProject === null ? 'bg-primary text-on-primary shadow-md' : 'glass-pill text-on-surface'}`}
            >
              All check-ins
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {projects.map((p) => (
              <div key={p.id} className={`glass-receipt rounded-3xl p-4 flex items-center justify-between gap-3 ${selectedProject === p.id ? 'border-2 border-primary' : ''}`}>
                <button type="button" onClick={() => { setSelectedProject(p.id); void load(p.id) }} className="flex-1 text-left font-geometric text-title-sm text-on-surface truncate">
                  {p.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${p.name}`}
                  onClick={async () => {
                    try {
                      await deleteProject(config, p.id)
                      if (selectedProject === p.id) setSelectedProject(null)
                      await load(selectedProject === p.id ? null : selectedProject)
                    } catch (e: any) { if (e?.code === 'invalid_token') onAuthExpired() }
                  }}
                  className="glass-pill w-8 h-8 rounded-full inline-flex items-center justify-center text-recording"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="New project"
              className="glass-input flex-1 min-w-0 rounded-2xl border-0 px-4 py-3 font-geometric text-body-md text-on-surface placeholder:text-muted/70"
            />
            <button type="button" onClick={onCreateProject} className="px-6 py-3 rounded-full bg-primary text-on-primary font-geometric text-label-lg">Add project</button>
          </div>
        </section>

        {error && <div role="alert" className="p-4 rounded-2xl bg-recording-tint border border-recording/20 font-geometric text-body-md text-on-surface">{error}</div>}

        <section className="flex flex-col gap-4" aria-label="Past check-ins">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-geometric text-headline-md text-on-surface">Past check-ins</h2>
            <button type="button" onClick={onNewCheckIn} className="px-6 py-3 rounded-full bg-primary text-on-primary font-geometric text-label-lg shadow-md">New check-in</button>
          </div>
          {loading ? (
            <p className="font-geometric text-body-md text-muted">Loading...</p>
          ) : checkIns.length === 0 ? (
            <div className="glass-surface rounded-3xl p-8 flex flex-col items-center text-center gap-4">
              <div className="w-14 h-14 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[28px]" aria-hidden="true">mic</span>
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="font-geometric text-headline-md text-on-surface">No check-ins yet</h3>
                <p className="font-geometric text-body-md text-muted">Your voice notes and drafts will appear here.</p>
              </div>
              <button type="button" onClick={onNewCheckIn} className="py-3.5 px-7 rounded-full bg-primary text-on-primary font-geometric text-label-lg shadow-md">Record your first check-in</button>
            </div>
          ) : (
            <ul className="flex flex-col gap-4">
              {checkIns.map((c) => (
                <li key={c.id} className="glass-surface rounded-3xl p-6 flex items-start justify-between gap-6">
                  <button type="button" onClick={() => onOpenCheckIn(c.id)} className="text-left min-w-0 flex-1 flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="glass-chip px-3 py-1 rounded-full font-geometric text-label-sm text-primary">
                        {projects.find((p) => p.id === c.project_id)?.name || 'Project'}
                      </span>
                      <span className="font-geometric text-label-sm text-muted">{new Date(c.created_at || '').toLocaleString()}</span>
                    </div>
                    <p className="font-geometric text-title-sm text-on-surface line-clamp-2">{c.transcript.slice(0, 120) || 'Untitled check-in'}</p>
                    {c.draft_platforms.length > 0 && <span className="font-geometric text-label-sm text-muted">{c.draft_platforms.join(' · ')}</span>}
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button type="button" aria-label="Open check-in" onClick={() => onOpenCheckIn(c.id)} className="glass-pill w-9 h-9 rounded-full inline-flex items-center justify-center">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try { await deleteCheckIn(config, c.id); await load() }
                        catch (e: any) { if (e?.code === 'invalid_token') onAuthExpired() }
                      }}
                      className="glass-pill px-4 py-2 rounded-full font-geometric text-label-lg text-recording"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      {dockProps ? <Dock {...dockProps} /> : null}
    </AiryShell>
  )
}
