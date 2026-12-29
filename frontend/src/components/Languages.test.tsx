import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import NewCheckIn from './NewCheckIn'
import Preferences from './Preferences'
import { getMe } from '../lib/api'
import type { Language } from '../types'

vi.mock('../lib/api', () => ({ getMe: vi.fn(), updateMe: vi.fn() }))

const LABELS: [Language, string][] = [
  ['english', 'English'],
  ['hinglish', 'Hinglish'],
  ['tamil', 'Tamil'],
  ['kannada', 'Kannada'],
  ['malayalam', 'Malayalam'],
]

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('five-language selector', () => {
  it('shows all five labels in New check-in with wrapping layout and updates selection', () => {
    const onLanguageChange = vi.fn()
    render(
      <NewCheckIn
        checkIn={{ transcript: '', audioUrl: null, durationSeconds: null, language: 'tamil', tone: 'natural' }}
        onTranscriptChange={() => {}}
        onAudioReady={() => {}}
        onLanguageChange={onLanguageChange}
        onToneChange={() => {}}
        onGenerate={() => {}}
        generating={false}
        error={null}
        repoUrl=""
        onRepoUrlChange={() => {}}
        onLoadGitHub={() => {}}
        github={null}
        githubLoading={false}
        githubError={null}
        selectedCommitShas={[]}
        onToggleCommit={() => {}}
        includeReadme={false}
        onIncludeReadmeChange={() => {}}
      />,
    )

    for (const [, label] of LABELS) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy()
    }
    const tamil = screen.getByRole('button', { name: 'Tamil' })
    expect(tamil.getAttribute('aria-pressed')).toBe('true')
    expect(tamil.parentElement?.className).toContain('flex-wrap')

    fireEvent.click(screen.getByRole('button', { name: 'Kannada' }))
    expect(onLanguageChange).toHaveBeenCalledWith('kannada')
    fireEvent.click(screen.getByRole('button', { name: 'Malayalam' }))
    expect(onLanguageChange).toHaveBeenCalledWith('malayalam')
  })

  it('shows all five labels in Preferences with wrapping layout and updates selection', async () => {
    vi.mocked(getMe).mockResolvedValue({
      id: 'u1',
      email: 'dev@example.com',
      display_name: 'Taha',
      role: 'Builder',
      language: 'hinglish',
      tone: 'natural',
    })
    render(
      <Preferences
        config={{ supabase_url: 'https://example.supabase.co', supabase_publishable_key: 'key', supabase_enabled: true }}
        onBack={() => {}}
        onSignOut={() => {}}
        onSaved={() => {}}
        onAuthExpired={() => {}}
      />,
    )

    await waitFor(() => expect(screen.getByRole('button', { name: 'Hinglish' }).getAttribute('aria-pressed')).toBe('true'))
    for (const [, label] of LABELS) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy()
    }
    const malayalam = screen.getByRole('button', { name: 'Malayalam' })
    expect(malayalam.parentElement?.className).toContain('flex-wrap')
    fireEvent.click(malayalam)
    expect(malayalam.getAttribute('aria-pressed')).toBe('true')
  })
})
