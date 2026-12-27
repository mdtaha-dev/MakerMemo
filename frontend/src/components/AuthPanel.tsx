import { useState } from 'react'
import { supabaseSignIn, supabaseSignUp } from '../lib/api'
import AiryShell from './AiryShell'

type Props = {
  supabaseUrl: string
  anonKey: string
  onSignedIn: () => void
  onClose: () => void
}

export default function AuthPanel({ supabaseUrl, anonKey, onSignedIn, onClose }: Props) {
  const [mode, setMode] = useState<'signin' | 'register'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null); setNotice(null); setLoading(true)
    try {
      if (mode === 'register') {
        const result = await supabaseSignUp(supabaseUrl, anonKey, email.trim(), password)
        if ('confirmation_required' in result) { setNotice('Account created. Check your email to confirm, then sign in.'); setMode('signin') }
        else { onSignedIn() }
      } else {
        await supabaseSignIn(supabaseUrl, anonKey, email.trim(), password)
        onSignedIn()
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not sign in.') }
    finally { setLoading(false) }
  }

  return (
    <AiryShell contentClassName="max-w-lg min-h-screen flex items-center justify-center py-12">
      <div className="w-full glass-surface rounded-3xl p-6 sm:p-8 flex flex-col gap-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-geometric text-display-md-mobile sm:text-display-md text-on-surface">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
            <p className="font-geometric text-body-md text-muted mt-2">Optional. Save projects and check-ins.</p>
          </div>
          <button type="button" onClick={onClose} className="glass-pill px-4 py-2 rounded-full font-geometric text-label-lg text-on-surface">Back</button>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-geometric text-label-sm text-muted">Email</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="glass-input rounded-2xl border border-border px-4 py-3 font-geometric text-body-md text-on-surface" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-geometric text-label-sm text-muted">Password</span>
            <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="glass-input rounded-2xl border border-border px-4 py-3 font-geometric text-body-md text-on-surface" />
          </label>
          {error && <div role="alert" className="p-4 rounded-2xl bg-recording-tint border border-recording/20 font-geometric text-body-md text-on-surface">{error}</div>}
          {notice && <div className="p-4 rounded-2xl bg-white/70 border border-border font-geometric text-body-md text-on-surface">{notice}</div>}
          <button type="submit" disabled={loading} className="px-5 py-3.5 rounded-full bg-primary text-on-primary font-geometric text-label-lg disabled:opacity-50 shadow-md">
            {loading ? 'Please wait...' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="glass-pill p-1.5 rounded-full inline-flex items-center gap-1 w-full" role="tablist" aria-label="Account mode">
          {(['signin', 'register'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => { setMode(m); setError(null); setNotice(null) }}
              className={`flex-1 py-2.5 px-5 rounded-full font-geometric text-label-lg ${mode === m ? 'bg-primary text-on-primary shadow-sm' : 'text-on-surface'}`}
            >
              {m === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} className="glass-pill px-6 py-3 rounded-full font-geometric text-label-lg text-on-surface self-center">Continue without account</button>
        <p className="font-geometric text-body-md text-muted border-t border-border/70 pt-4">
          Privacy: audio is used for transcription and not stored. Signed-in check-ins store transcript, selected proof, and drafts in your Supabase project.
        </p>
      </div>
    </AiryShell>
  )
}
