export type Platform = 'linkedin' | 'x'
export type Language = 'english' | 'hinglish'
export type Tone = 'natural' | 'professional' | 'casual' | 'technical'
export type EvidenceType = 'transcript' | 'github_commit' | 'github_readme'

export interface Sentence {
  text: string
  evidence_ids: string[]
  supported: boolean
  reason: string | null
}

export interface Draft {
  platform: Platform
  sentences: Sentence[]
  content: string
  facts_used: string[]
  missing_information: string[]
  over_limit: boolean
  warnings: string[]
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
