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
      <div className="w-full glass-surface rounded-3xl p-6 sm:p-8 flex flex-col gap-5">
        <button
          type="button"
          onClick={onClose}
          className="btn btn-quiet self-start -ml-2 px-2 text-muted"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span>
          Back
        </button>

        <div className="flex flex-col gap-1.5">
          <h1 className="font-geometric text-display-md-mobile sm:text-display-md text-on-surface">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
          <p className="font-geometric text-body-md text-muted">Optional. Save projects and check-ins.</p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-full bg-[#2438B8]/[0.08] p-1" role="tablist" aria-label="Account mode">
          {(['signin', 'register'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => { setMode(m); setError(null); setNotice(null) }}
              className={`btn min-h-[44px] px-3 whitespace-nowrap focus-visible:ring-offset-0 ${mode === m ? 'glass-droplet' : 'btn-quiet text-[#172033]'}`}
            >
              {m === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-geometric text-label-sm text-muted">Email</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="form-field" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-geometric text-label-sm text-muted">Password</span>
            <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" className="form-field" />
          </label>
          {error && <div role="alert" className="p-4 rounded-2xl bg-recording-tint border border-recording/20 font-geometric text-body-md text-on-surface">{error}</div>}
          {notice && <div className="p-4 rounded-2xl bg-white/70 border border-border font-geometric text-body-md text-on-surface">{notice}</div>}
          <button type="submit" disabled={loading} className="btn btn-primary w-full h-12">
            {loading ? 'Please wait...' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button type="button" onClick={onClose} className="btn btn-quiet self-center px-3 text-muted underline underline-offset-4 hover:text-primary">
          Continue without account
        </button>
        <p className="font-geometric text-body-md text-muted border-t border-border/70 pt-4">
          Privacy: audio is used for transcription and not stored. Signed-in check-ins store transcript, selected proof, and drafts in your Supabase project.
        </p>
      </div>
    </AiryShell>
  )
}
