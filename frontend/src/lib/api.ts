import type {
  CheckInDetail,
  CheckInSummary,
  ConfigResponse,
  Draft,
  Language,
  Profile,
  Project,
  Tone,
} from '../types'

export type AuthSession = {
  access_token: string
  refresh_token: string
  expires_at?: number // epoch seconds
  user?: { id: string; email?: string }
}

const SESSION_KEY = 'makermemo_session'

export function loadSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed.access_token === 'string' && typeof parsed.refresh_token === 'string') {
      return parsed as AuthSession
    }
  } catch { /* ignore */ }
  return null
}

export function storeSession(session: AuthSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY)
}

async function readJson<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg = typeof (body as any)?.message === 'string' ? (body as any).message : 'Request failed.'
    const err = new Error(msg) as Error & { code?: string; status?: number }
    err.code = typeof (body as any)?.code === 'string' ? (body as any).code : undefined
    err.status = res.status
    throw err
  }
  return body as T
}

let refreshPromise: Promise<AuthSession | null> | null = null

async function refreshSession(config: ConfigResponse): Promise<AuthSession | null> {
  if (!config.supabase_url || !config.supabase_publishable_key) return null
  const current = loadSession()
  if (!current?.refresh_token) return null
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const res = await fetch(`${config.supabase_url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: config.supabase_publishable_key!, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: current.refresh_token }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || typeof (body as any)?.access_token !== 'string') {
        clearSession()
        return null
      }
      const next: AuthSession = {
        access_token: (body as any).access_token,
        refresh_token: (body as any).refresh_token || current.refresh_token,
        expires_at: typeof (body as any).expires_at === 'number' ? (body as any).expires_at : undefined,
        user: (body as any).user ? { id: (body as any).user.id, email: (body as any).user.email } : current.user,
      }
      storeSession(next)
      return next
    })().finally(() => { refreshPromise = null })
  }
  return refreshPromise
}

export async function getValidAccessToken(config: ConfigResponse): Promise<string | null> {
  const session = loadSession()
  if (!session) return null
  const now = Math.floor(Date.now() / 1000)
  if (session.expires_at && session.expires_at > now + 30) return session.access_token
  const refreshed = await refreshSession(config)
  return refreshed?.access_token ?? null
}

async function authFetch<T>(config: ConfigResponse, path: string, init: RequestInit = {}): Promise<T> {
  const token = await getValidAccessToken(config)
  if (!token) {
    clearSession()
    const err = new Error('Please sign in again.') as Error & { code?: string; status?: number }
    err.code = 'invalid_token'; err.status = 401
    throw err
  }
  const doFetch = (t: string) => fetch(path, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${t}` },
  })
  let res = await doFetch(token)
  if (res.status === 401) {
    const refreshed = await refreshSession(config)
    if (!refreshed) {
      clearSession()
      const err = new Error('Your session expired. Please sign in again.') as Error & { code?: string; status?: number }
      err.code = 'invalid_token'; err.status = 401
      throw err
    }
    res = await doFetch(refreshed.access_token)
  }
  return readJson<T>(res)
}

export async function getConfig(): Promise<ConfigResponse> {
  const res = await fetch('/api/config')
  return readJson<ConfigResponse>(res)
}

export async function getMe(config: ConfigResponse): Promise<Profile> {
  return authFetch<Profile>(config, '/api/me')
}

export async function updateMe(config: ConfigResponse, payload: { display_name: string | null; role: string | null; language: Language; tone: Tone }): Promise<Profile> {
  return authFetch<Profile>(config, '/api/me', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function listProjects(config: ConfigResponse): Promise<Project[]> {
  return authFetch<Project[]>(config, '/api/projects')
}

export async function createProject(config: ConfigResponse, payload: { name: string; description?: string | null; github_repo?: string | null }): Promise<Project> {
  return authFetch<Project>(config, '/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function deleteProject(config: ConfigResponse, id: string): Promise<void> {
  const token = await getValidAccessToken(config)
  if (!token) { clearSession(); throw new Error('Please sign in again.') }
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok && res.status !== 204) await readJson(res)
}

export async function listCheckIns(config: ConfigResponse, projectId?: string | null): Promise<CheckInSummary[]> {
  const q = projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''
  return authFetch<CheckInSummary[]>(config, `/api/check-ins${q}`)
}

export async function getCheckIn(config: ConfigResponse, id: string): Promise<CheckInDetail> {
  return authFetch<CheckInDetail>(config, `/api/check-ins/${encodeURIComponent(id)}`)
}

export async function deleteCheckIn(config: ConfigResponse, id: string): Promise<void> {
  const token = await getValidAccessToken(config)
  if (!token) { clearSession(); throw new Error('Please sign in again.') }
  const res = await fetch(`/api/check-ins/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok && res.status !== 204) await readJson(res)
}

export type SaveCheckInPayload = {
  project_id: string
  transcript: string
  evidence: Array<{ ref: string; type: 'transcript' | 'github_commit' | 'github_readme' | 'screenshot'; text: string; source_url?: string | null; storage_path?: string | null; meta: Record<string, unknown> }>
  drafts: Draft[]
}

export async function saveCheckIn(config: ConfigResponse, payload: SaveCheckInPayload): Promise<CheckInDetail> {
  return authFetch<CheckInDetail>(config, '/api/check-ins', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function updateDraft(config: ConfigResponse, draftId: string, draft: Draft): Promise<void> {
  await authFetch(config, `/api/drafts/${encodeURIComponent(draftId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content: draft.content,
      sentences: draft.sentences,
      facts_used: draft.facts_used,
      missing_information: draft.missing_information,
      warnings: draft.warnings || [],
      over_limit: !!draft.over_limit,
    }),
  })
}

export async function createDraftRevision(config: ConfigResponse, checkInId: string, draft: Draft): Promise<Draft & { id: string; check_in_id: string }> {
  return authFetch(config, `/api/check-ins/${encodeURIComponent(checkInId)}/drafts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      platform: draft.platform,
      content: draft.content,
      sentences: draft.sentences,
      facts_used: draft.facts_used,
      missing_information: draft.missing_information,
      warnings: draft.warnings || [],
      over_limit: !!draft.over_limit,
      status: draft.status || 'draft',
    }),
  })
}

// Supabase Auth (direct REST, no supabase-js dependency)
export async function supabaseSignUp(supabaseUrl: string, anonKey: string, email: string, password: string): Promise<AuthSession | { confirmation_required: true }> {
  const res = await fetch(`${supabaseUrl}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((body as any)?.msg || (body as any)?.error_description || (body as any)?.message || 'Could not create account.')
  if ((body as any)?.access_token) {
    const session: AuthSession = {
      access_token: (body as any).access_token,
      refresh_token: (body as any).refresh_token,
      expires_at: (body as any).expires_at,
      user: (body as any).user ? { id: (body as any).user.id, email: (body as any).user.email } : undefined,
    }
    storeSession(session)
    return session
  }
  return { confirmation_required: true }
}

export async function supabaseSignIn(supabaseUrl: string, anonKey: string, email: string, password: string): Promise<AuthSession> {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((body as any)?.error_description || (body as any)?.msg || (body as any)?.message || 'Could not sign in.')
  const session: AuthSession = {
    access_token: (body as any).access_token,
    refresh_token: (body as any).refresh_token,
    expires_at: (body as any).expires_at,
    user: (body as any).user ? { id: (body as any).user.id, email: (body as any).user.email } : undefined,
  }
  storeSession(session)
  return session
}

export async function supabaseSignOut(supabaseUrl: string, anonKey: string): Promise<void> {
  const session = loadSession()
  try {
    if (session?.access_token) {
      await fetch(`${supabaseUrl}/auth/v1/logout`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${session.access_token}` },
      })
    }
  } finally {
    clearSession()
  }
}
