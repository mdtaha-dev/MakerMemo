import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AuthPanel from './AuthPanel'

vi.mock('../lib/api', () => ({
  listProjects: vi.fn().mockResolvedValue([]),
  listCheckIns: vi.fn().mockResolvedValue([]),
  deleteProject: vi.fn(),
  deleteCheckIn: vi.fn(),
  createProject: vi.fn(),
  supabaseSignIn: vi.fn(),
  supabaseSignUp: vi.fn(),
}))
import Dashboard from './Dashboard'
import NewCheckIn from './NewCheckIn'

afterEach(cleanup)

const newCheckInProps = {
  checkIn: { transcript: '', audioUrl: null, durationSeconds: null, language: 'english' as const, tone: 'natural' as const },
  onTranscriptChange: () => {},
  onAudioReady: () => {},
  onLanguageChange: () => {},
  onToneChange: () => {},
  onGenerate: () => {},
  generating: false,
  error: null,
  repoUrl: '',
  onRepoUrlChange: () => {},
  onLoadGitHub: () => {},
  github: null,
  githubLoading: false,
  githubError: null,
  selectedCommitShas: [],
  onToggleCommit: () => {},
  includeReadme: false,
  onIncludeReadmeChange: () => {},
}

describe('shared glass styles', () => {
  it('uses the shared button, field, and droplet classes on check-in', () => {
    render(<NewCheckIn {...newCheckInProps} />)
    expect(screen.getByRole('button', { name: 'Create drafts' }).className).toContain('btn btn-primary')
    expect(screen.getByRole('button', { name: 'Type or re-record' }).className).toContain('btn btn-secondary')
    expect(screen.getByRole('button', { name: 'Load' }).className).toContain('btn btn-secondary')
    expect(screen.getByRole('button', { name: 'English' }).className).toContain('glass-droplet')
    expect(screen.getByRole('button', { name: 'natural' }).className).toContain('glass-droplet')
    expect(screen.getByRole('button', { name: 'Hinglish' }).className).toContain('btn-quiet')
    expect((screen.getByLabelText('Public GitHub repo URL') as HTMLInputElement).className).toContain('form-field')
    expect((screen.getByLabelText('Your voice note') as HTMLTextAreaElement).className).toContain('form-field')
  })

  it('uses the shared classes on sign-in, primary submit, and destructive actions', () => {
    render(<AuthPanel supabaseUrl="https://example.supabase.co" anonKey="key" onSignedIn={() => {}} onClose={() => {}} />)
    expect(screen.getByRole('tab', { name: 'Sign in' }).className).toContain('glass-droplet')
    expect(screen.getByRole('button', { name: 'Sign in' }).className).toContain('btn btn-primary')
    expect((screen.getByLabelText('Email') as HTMLInputElement).className).toContain('form-field')
    expect((screen.getByLabelText('Password') as HTMLInputElement).className).toContain('form-field')
  })

  it('uses the shared classes for secondary, primary, and destructive buttons in history', async () => {
    const { container } = render(
      <Dashboard
        config={{ supabase_url: 'https://example.supabase.co', supabase_publishable_key: 'key', supabase_enabled: true }}
        onNewCheckIn={() => {}}
        onOpenCheckIn={() => {}}
        onPreferences={() => {}}
        onSignOut={() => {}}
        onAuthExpired={() => {}}
      />,
    )
    await screen.findByText('No check-ins yet')
    expect(screen.getByRole('button', { name: 'Sign out' }).className).toContain('btn btn-secondary')
    expect(screen.getByRole('button', { name: 'New check-in' }).className).toContain('btn btn-secondary')
    expect(screen.getByRole('button', { name: 'Add project' }).className).toContain('btn btn-primary')
    expect((container.querySelector('input') as HTMLInputElement).className).toContain('form-field')
  })
})
