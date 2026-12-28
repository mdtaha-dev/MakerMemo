import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import NewCheckIn from './NewCheckIn'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('NewCheckIn layout', () => {
  it('keeps the sound toggle and Sign in pill together in the home header', () => {
    render(
      <NewCheckIn
        checkIn={{ transcript: '', audioUrl: null, durationSeconds: null, language: 'english', tone: 'natural' }}
        onTranscriptChange={() => {}}
        onAudioReady={() => {}}
        onLanguageChange={() => {}}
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
        authAction={<button type="button" className="btn btn-secondary px-4">Sign in</button>}
      />,
    )
    const sound = screen.getByRole('button', { name: 'Mute sounds' })
    const signIn = screen.getByRole('button', { name: 'Sign in' })
    expect(sound.parentElement).toBe(signIn.parentElement)
    expect(sound.parentElement?.className).toContain('ml-auto')
    expect(sound.className).not.toContain('fixed')
  })

  it('puts Create drafts first, both action buttons 48px tall, and keeps disabled readable', () => {
    render(
      <NewCheckIn
        checkIn={{ transcript: '', audioUrl: null, durationSeconds: null, language: 'english', tone: 'natural' }}
        onTranscriptChange={() => {}}
        onAudioReady={() => {}}
        onLanguageChange={() => {}}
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
    const create = screen.getByRole('button', { name: 'Create drafts' })
    const rerecord = screen.getByRole('button', { name: 'Type or re-record' })
    expect(create.compareDocumentPosition(rerecord) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(create.className).toContain('h-12')
    expect(rerecord.className).toContain('h-12')
    expect(create.className).toContain('disabled:text-[#2438B8]/85')
    expect(create.className).not.toContain('disabled:opacity-50')
  })
})
