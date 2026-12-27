import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DraftEditor from './DraftEditor'
import type { CheckIn, Draft, Receipt } from '../types'

const checkIn: CheckIn = {
  transcript: 'Shipped the worker fix.',
  audioUrl: null,
  durationSeconds: 8,
  language: 'english',
  tone: 'natural',
}

const receipts: Receipt[] = [
  { id: 'ev_1', number: 1, kind: 'transcript', label: 'Voice memo', transcript: checkIn.transcript, audioUrl: null, durationSeconds: 8 },
]

const drafts: Draft[] = [
  {
    id: 'd1',
    check_in_id: 'c1',
    platform: 'linkedin',
    sentences: [{ text: 'Shipped the worker fix.', evidence_ids: ['ev_1'], supported: true, reason: null }],
    content: 'Shipped the worker fix.',
    facts_used: [],
    missing_information: [],
    over_limit: false,
    warnings: [],
  },
]

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderEditor(rewriteResponse: { ok: boolean; message: string }) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: rewriteResponse.ok, json: async () => ({ draft: null, message: rewriteResponse.message }) }))
  render(
    <DraftEditor
      checkIn={checkIn}
      drafts={drafts}
      receipts={receipts}
      message={null}
      onNewCheckIn={() => {}}
    />,
  )
  fireEvent.change(document.getElementById('edit-instruction') as HTMLTextAreaElement, { target: { value: 'make it shorter' } })
  fireEvent.click(screen.getByRole('button', { name: 'Apply edit' }))
}

describe('DraftEditor notices and Proof heading', () => {
  it('shows no-change feedback in neutral grey, not red', async () => {
    renderEditor({ ok: true, message: 'No change made.' })
    const notice = await screen.findByText("Nothing to change. Try a specific edit, like 'make it shorter' or 'more casual'.")
    expect(notice.className).toContain('text-muted')
    expect(notice.getAttribute('role')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps a specific refusal reason from the server', async () => {
    renderEditor({ ok: true, message: "Not added: your receipts don't mention payments." })
    const notice = await screen.findByText("Not added: your receipts don't mention payments.")
    expect(notice.className).toContain('text-muted')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps real errors in red', async () => {
    renderEditor({ ok: false, message: 'Rewrite service unavailable.' })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('Rewrite service unavailable.')
    expect(alert.className).toContain('text-recording')
  })

  it('shows the Proof heading only once', async () => {
    renderEditor({ ok: true, message: 'No change made.' })
    await waitFor(() => expect(screen.getByText("Nothing to change. Try a specific edit, like 'make it shorter' or 'more casual'.")).toBeTruthy())
    expect(screen.getAllByRole('heading', { name: 'Proof' })).toHaveLength(1)
  })
})
