export type Platform = 'linkedin' | 'x'
export type Language = 'english' | 'hinglish'
export type Tone = 'natural' | 'professional' | 'casual' | 'technical'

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
