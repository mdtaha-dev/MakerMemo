import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DraftEditor from './DraftEditor'
import type { CheckIn, Draft, Receipt } from '../types'

const checkIn: CheckIn = {
  transcript: 'Today I added auth and login for MakerMemo and pushed the commit.',
  audioUrl: null,
  durationSeconds: 12,
  language: 'english',
  tone: 'natural',
}

const receipts: Receipt[] = [
  {
    id: 'ev_1',
    number: 1,
    kind: 'transcript',
    label: 'Voice memo',
    transcript: checkIn.transcript,
    audioUrl: null,
    durationSeconds: 12,
  },
  {
    id: 'gh_commit_a1b2c3d',
    number: 2,
    kind: 'github_commit',
    label: 'GitHub commit',
    shortSha: 'a1b2c3d',
    message: 'Add Supabase auth',
    date: '2026-12-27',
    author: 'dev',
    htmlUrl: 'https://github.com/example/repo/commit/a1b2c3d',
    repo: 'example/repo',
  },
]

const initialDrafts: Draft[] = [
  {
    id: 'draft-linkedin-1',
    check_in_id: 'checkin-1',
    platform: 'linkedin',
    sentences: [
      {
        text: 'Today I added auth and login for MakerMemo.',
        evidence_ids: ['ev_1'],
        supported: true,
        reason: null,
      },
      {
        text: 'I pushed the Add Supabase auth commit.',
        evidence_ids: ['gh_commit_a1b2c3d'],
        supported: true,
        reason: null,
      },
    ],
    content: 'Today I added auth and login for MakerMemo. I pushed the Add Supabase auth commit.',
    facts_used: [],
    missing_information: [],
    over_limit: false,
    warnings: [],
  },
  {
    id: 'draft-x-1',
    check_in_id: 'checkin-1',
    platform: 'x',
    sentences: [
      {
        text: 'Today I added auth and login for MakerMemo.',
        evidence_ids: ['ev_1'],
        supported: true,
        reason: null,
      },
    ],
    content: 'Today I added auth and login for MakerMemo.',
    facts_used: [],
    missing_information: [],
    over_limit: false,
    warnings: [],
  },
]

const rewrittenLinkedIn: Draft = {
  ...initialDrafts[0],
  id: 'draft-linkedin-2',
  check_in_id: 'checkin-1',
  sentences: [
    {
      text: 'Today I added auth and login for MakerMemo in a single update.',
      evidence_ids: ['ev_1', 'gh_commit_a1b2c3d'],
      supported: true,
      reason: null,
    },
  ],
  content: 'Today I added auth and login for MakerMemo in a single update.',
}

type ChangeRecord = { draft: Draft; opts?: { revision?: boolean } }

/** Mirrors App.tsx: `key` changes only for a new check-in, not for draft updates. */
function EditorHost({ changes }: { changes: ChangeRecord[] }) {
  const [drafts, setDrafts] = useState<Draft[]>(() => initialDrafts.map((d) => ({ ...d })))
  return (
    <DraftEditor
      key="checkin-1"
      checkIn={checkIn}
      drafts={drafts}
      receipts={receipts}
      message={null}
      onNewCheckIn={() => {}}
      onDraftChange={(draft, opts) => {
        changes.push({ draft, opts })
        setDrafts((prev) => prev.map((d) => (d.platform === draft.platform ? draft : d)))
      }}
    />
  )
}

function mockRewrite(body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => body,
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('DraftEditor voice edit undo', () => {
  it('shows Edit applied + Undo, survives platform switching, and restores sentences, highlights and proof links for that platform only', async () => {
    const changes: ChangeRecord[] = []
    mockRewrite({ draft: rewrittenLinkedIn, message: null })
    render(<EditorHost changes={changes} />)

    const instruction = document.getElementById('edit-instruction') as HTMLTextAreaElement
    fireEvent.change(instruction, { target: { value: 'make it one sentence' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply edit' }))

    await waitFor(() => {
      expect(screen.getByText('Edit applied')).toBeTruthy()
    })
    const undoButton = screen.getByRole('button', { name: 'Undo' })
    const applyButton = screen.getByRole('button', { name: 'Apply edit' })
    // Undo and "Edit applied" are in the same row as Apply edit.
    expect(applyButton.parentElement?.contains(undoButton)).toBe(true)
    expect(applyButton.parentElement?.contains(screen.getByText('Edit applied'))).toBe(true)
    expect(screen.getByText(rewrittenLinkedIn.content)).toBeTruthy()
    expect(changes).toHaveLength(1)
    expect(changes[0].opts).toEqual({ revision: true })

    // Switching to X keeps X intact and shows no Undo there.
    fireEvent.click(screen.getByRole('tab', { name: 'X' }))
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(screen.getByText(initialDrafts[1].content)).toBeTruthy()

    // Switching back to LinkedIn still has Undo (not lost on platform switch or draft prop update).
    fireEvent.click(screen.getByRole('tab', { name: 'LinkedIn' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy()
    expect(screen.getByText(rewrittenLinkedIn.content)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    await waitFor(() => {
      expect(screen.getByText('Previous draft restored.')).toBeTruthy()
    })
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(screen.queryByText(rewrittenLinkedIn.content)).toBeNull()
    expect(screen.queryByText('No proof yet')).toBeNull()

    // Previous sentences, highlight markers and proof links are back.
    const panel = document.getElementById('panel-linkedin')
    expect(panel).toBeTruthy()
    const region = within(panel as HTMLElement)
    expect(region.getByText(initialDrafts[0].sentences[0].text)).toBeTruthy()
    expect(region.getByText(initialDrafts[0].sentences[1].text)).toBeTruthy()
    expect(region.getByRole('button', { name: 'View proof 1' })).toBeTruthy()
    expect(region.getByRole('button', { name: 'View proof 2' })).toBeTruthy()
    expect(region.queryAllByText('No proof yet')).toHaveLength(0)

    // Saved draft update (signed in) receives the previous draft as a new revision.
    expect(changes).toHaveLength(2)
    expect(changes[1].opts).toEqual({ revision: true })
    expect(changes[1].draft.content).toBe(initialDrafts[0].content)
    expect(changes[1].draft.sentences).toEqual(initialDrafts[0].sentences)

    // X was never touched.
    fireEvent.click(screen.getByRole('tab', { name: 'X' }))
    expect(screen.getByText(initialDrafts[1].content)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
})
