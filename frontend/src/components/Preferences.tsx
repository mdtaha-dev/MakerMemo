import { useEffect, useState } from 'react'
import type { ConfigResponse, Language, Profile, Tone } from '../types'
import { getMe, updateMe } from '../lib/api'

type Props = {
  config: ConfigResponse
  onBack: () => void
  onSaved: (profile: Profile) => void
  onAuthExpired: () => void
}

const TONES: Tone[] = ['natural', 'professional', 'casual', 'technical']

export default function Preferences({ config, onBack, onSaved, onAuthExpired }: Props) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    getMe(config).then(setProfile).catch((e: any) => {
      if (e?.code === 'invalid_token') { onAuthExpired(); return }
      setError(e instanceof Error ? e.message : 'Could not load profile.')
    })
  }, [config.supabase_url])

  if (!profile) {
    return <div className="min-h-screen bg-background p-8 font-body text-body-md text-muted">{error || 'Loading...'}</div>
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const saved = await updateMe(config, {
        display_name: profile.display_name,
        role: profile.role,
        language: profile.language,
        tone: profile.tone,
      })
      setProfile(saved)
      onSaved(saved)
    } catch (err: any) {
      if (err?.code === 'invalid_token') { onAuthExpired(); return }
      setError(err instanceof Error ? err.message : 'Could not save preferences.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-surface border-b border-border px-4 sm:px-8 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <span className="font-headline text-headline-md text-on-surface">MakerMemo</span>
          <span className="font-body text-body-md text-muted">Preferences</span>
        </div>
        <button type="button" onClick={onBack} className="font-label text-label-lg text-primary underline underline-offset-4">Back</button>
      </header>
      <main className="max-w-3xl mx-auto p-4 sm:p-8">
        <form onSubmit={save} className="bg-surface border border-border rounded p-6 flex flex-col gap-5">
          <div>
            <h1 className="font-display text-display-md-mobile sm:text-display-md text-on-background">Preferences</h1>
            <p className="font-body text-body-md text-muted mt-1">These defaults are used for new check-ins.</p>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-muted">Display name</span>
            <input value={profile.display_name || ''} onChange={(e) => setProfile({ ...profile, display_name: e.target.value })} className="rounded bg-background border border-border px-3 py-2 font-body text-body-md" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-muted">Role</span>
            <input value={profile.role || ''} onChange={(e) => setProfile({ ...profile, role: e.target.value })} className="rounded bg-background border border-border px-3 py-2 font-body text-body-md" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-muted">Default language</span>
            <select value={profile.language} onChange={(e) => setProfile({ ...profile, language: e.target.value as Language })} className="rounded bg-background border border-border px-3 py-2 font-body text-body-md">
              <option value="english">English</option>
              <option value="hinglish">Hinglish</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-muted">Default tone</span>
            <select value={profile.tone} onChange={(e) => setProfile({ ...profile, tone: e.target.value as Tone })} className="rounded bg-background border border-border px-3 py-2 font-body text-body-md capitalize">
              {TONES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          {error && <div role="alert" className="p-3 rounded bg-recording-tint border border-border font-body text-body-md">{error}</div>}
          <div className="flex items-center gap-3">
            <button type="submit" disabled={saving} className="px-4 py-2.5 rounded bg-primary text-on-primary font-label text-label-lg disabled:opacity-50">{saving ? 'Saving...' : 'Save preferences'}</button>
            <span className="font-body text-body-md text-muted">{profile.email}</span>
          </div>
          <p className="font-body text-body-md text-muted border-t border-border pt-4">Privacy: MakerMemo does not store audio. Signed-in mode stores transcripts, selected proof, and drafts in your Supabase project.</p>
        </form>
      </main>
    </div>
  )
}
