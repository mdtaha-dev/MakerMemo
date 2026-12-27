import { useState } from 'react'
import { supabaseSignIn, supabaseSignUp } from '../lib/api'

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
    setError(null)
    setNotice(null)
    setLoading(true)
    try {
      if (mode === 'register') {
        const result = await supabaseSignUp(supabaseUrl, anonKey, email.trim(), password)
        if ('confirmation_required' in result) {
          setNotice('Account created. Check your email to confirm, then sign in.')
          setMode('signin')
        } else {
          onSignedIn()
        }
      } else {
        await supabaseSignIn(supabaseUrl, anonKey, email.trim(), password)
        onSignedIn()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background px-4 py-8 flex items-center justify-center">
      <div className="w-full max-w-md bg-surface border border-border rounded p-6 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-headline-md text-on-surface">{mode === 'signin' ? 'Sign in' : 'Create account'}</h1>
            <p className="font-body text-body-md text-muted mt-1">Optional. Save projects and check-ins.</p>
          </div>
          <button type="button" onClick={onClose} className="font-label text-label-lg text-primary underline underline-offset-4">Back</button>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-muted">Email</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded bg-background border border-border px-3 py-2 font-body text-body-md" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-muted">Password</span>
            <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="rounded bg-background border border-border px-3 py-2 font-body text-body-md" />
          </label>
          {error && <div role="alert" className="p-3 rounded bg-recording-tint border border-border font-body text-body-md text-on-surface">{error}</div>}
          {notice && <div className="p-3 rounded bg-background border border-border font-body text-body-md text-on-surface">{notice}</div>}
          <button type="submit" disabled={loading} className="px-4 py-2.5 rounded bg-primary text-on-primary font-label text-label-lg disabled:opacity-50">
            {loading ? 'Please wait...' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="font-body text-body-md text-muted">
          {mode === 'signin' ? "No account? " : "Already have an account? "}
          <button type="button" onClick={() => { setMode(mode === 'signin' ? 'register' : 'signin'); setError(null); setNotice(null) }} className="text-primary underline underline-offset-4">
            {mode === 'signin' ? 'Create one' : 'Sign in'}
          </button>
        </p>
        <p className="font-body text-body-md text-muted border-t border-border pt-4">
          Privacy: audio is used for transcription and not stored. Signed-in check-ins store transcript, selected proof, and drafts in your Supabase project.
        </p>
      </div>
    </div>
  )
}
