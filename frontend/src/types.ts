export type Platform = 'linkedin' | 'x'
export type Language = 'english' | 'hinglish' | 'tamil' | 'kannada' | 'malayalam'
export type Tone = 'natural' | 'professional' | 'casual' | 'technical'
export type EvidenceType = 'transcript' | 'github_commit' | 'github_readme'
export type SpeakKey =
  | 'drafts_ready'
  | 'drafts_ready_missing_info'
  | 'edit_applied'
  | 'edit_refused'

export interface SpeakResponse {
  message: string
  audio: string
  content_type: string
}

export interface Sentence {
  text: string
  evidence_ids: string[]
  supported: boolean
  reason: string | null
}

export interface Draft {
  id?: string
  check_in_id?: string
  platform: Platform
  sentences: Sentence[]
  content: string
  facts_used: string[]
  missing_information: string[]
  hashtags?: string[]
  over_limit: boolean
  warnings: string[]
  status?: string
}

export interface GenerateResponse {
  drafts: Draft[]
  message: string | null
}

export interface EvidenceInput {
  id: string
  type: EvidenceType
  text: string
}

export interface CheckIn {
  transcript: string
  audioUrl: string | null
  durationSeconds: number | null
  language: Language
  tone: Tone
}

export interface GitHubCommit {
  sha: string
  short_sha: string
  message: string
  date: string | null
  author: string | null
  html_url: string
}

export interface GitHubContext {
  repo: string
  url: string
  description: string | null
  readme_excerpt: string | null
  commits: GitHubCommit[]
}

export type Receipt =
  | {
      id: string
      number: number
      kind: 'transcript'
      label: string
      transcript: string
      audioUrl: string | null
      durationSeconds: number | null
    }
  | {
      id: string
      number: number
      kind: 'github_commit'
      label: string
      shortSha: string
      message: string
      date: string | null
      author: string | null
      htmlUrl: string
      repo: string
    }
  | {
      id: string
      number: number
      kind: 'github_readme'
      label: string
      repo: string
      excerpt: string
      repoUrl: string
    }

export interface ConfigResponse {
  supabase_url: string | null
  supabase_publishable_key: string | null
  supabase_enabled: boolean
}

export interface Profile {
  id: string
  email: string | null
  display_name: string | null
  role: string | null
  language: Language
  tone: Tone
}

export interface Project {
  id: string
  name: string
  description: string | null
  github_repo: string | null
  created_at: string | null
  updated_at: string | null
}

export interface SavedEvidenceRecord {
  id: string
  check_in_id: string
  ref: string
  type: EvidenceType
  text: string
  source_url: string | null
  storage_path: string | null
  meta: Record<string, unknown>
}

export interface SavedDraftRecord extends Draft {
  id: string
  check_in_id: string
  status: string
  created_at: string | null
  updated_at: string | null
}

export interface CheckInSummary {
  id: string
  project_id: string
  transcript: string
  language: Language
  tone: Tone
  created_at: string | null
  draft_platforms: Platform[]
}

export interface CheckInDetail extends CheckInSummary {
  evidence: SavedEvidenceRecord[]
  drafts: SavedDraftRecord[]
}

