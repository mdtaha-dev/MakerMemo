import { useEffect, useState } from 'react'
import AiryShell from './AiryShell'
import type { ConfigResponse, Language, Profile, Tone } from '../types'
import { getMe, updateMe } from '../lib/api'

type Props = {
  config: ConfigResponse
  onBack: () => void
  onSignOut: () => void
  onSaved: (profile: Profile) => void
  onAuthExpired: () => void
}

const TONES: Tone[] = ['natural', 'professional', 'casual', 'technical']
const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'english', label: 'English' },
  { value: 'hinglish', label: 'Hinglish' },
  { value: 'tamil', label: 'Tamil' },
  { value: 'kannada', label: 'Kannada' },
  { value: 'malayalam', label: 'Malayalam' },
]

export default function Preferences({ config, onBack, onSignOut, onSaved, onAuthExpired }: Props) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    getMe(config).then(setProfile).catch((e: any) => {
      if (e?.code === 'invalid_token') { onAuthExpired(); return }
      setError(e instanceof Error ? e.message : 'Could not load profile.')
    })
  }, [config.supabase_url])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!profile) return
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
    <AiryShell contentClassName="max-w-2xl">
      <div className="flex items-center justify-between gap-4 mb-7">
        <button
          type="button"
          onClick={onBack}
          className="btn btn-quiet -ml-2 px-2 text-muted"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span>
          Back
        </button>
        <button type="button" onClick={onSignOut} className="btn btn-secondary px-4">Sign out</button>
      </div>

      <h1 className="font-geometric text-display-md-mobile sm:text-display-md text-on-surface mb-7">Preferences</h1>

      {!profile ? (
        <div className="glass-surface rounded-3xl p-8 font-geometric text-body-md text-muted" role={error ? 'alert' : undefined}>{error || 'Loading...'}</div>
      ) : (
        <form onSubmit={save} className="glass-surface sheet-enter rounded-3xl p-6 sm:p-8 flex flex-col gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="font-geometric text-label-sm text-muted">Name</span>
              <input value={profile.display_name || ''} onChange={(e) => setProfile({ ...profile, display_name: e.target.value })} placeholder="Your name" className="form-field" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-geometric text-label-sm text-muted">Role</span>
              <input value={profile.role || ''} onChange={(e) => setProfile({ ...profile, role: e.target.value })} placeholder="e.g. Indie developer" className="form-field" />
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="font-geometric text-label-sm text-muted">Language</span>
            <div className="flex flex-wrap gap-1 rounded-2xl bg-[#2438B8]/[0.08] p-1">
              {LANGUAGES.map(({ value, label }) => {
                const selected = profile.language === value
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setProfile({ ...profile, language: value })}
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
                const selected = profile.tone === t
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setProfile({ ...profile, tone: t })}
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

          {error && <div role="alert" className="p-4 rounded-2xl bg-recording-tint border border-recording/20 font-geometric text-body-md text-on-surface">{error}</div>}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3">
            <span className="font-geometric text-body-md text-muted">{profile.email}</span>
            <button type="submit" disabled={saving} className="btn btn-primary h-12 px-8">
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
          <p className="font-geometric text-body-md text-muted border-t border-border/70 pt-4">
            Privacy: audio is used for transcription and not stored. Signed-in check-ins store transcript, selected proof, and drafts in your Supabase project.
          </p>
        </form>
      )}
    </AiryShell>
  )
}
