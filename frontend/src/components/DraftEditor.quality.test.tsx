import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DraftEditor from './DraftEditor'
import type { CheckIn, Draft, Receipt } from '../types'

const checkIn: CheckIn = {
  transcript: 'Shipped FastAPI caching.',
  audioUrl: null,
  durationSeconds: 8,
  language: 'english',
  tone: 'natural',
}

const receipts: Receipt[] = [
  { id: 'ev_1', number: 1, kind: 'transcript', label: 'Voice memo', transcript: checkIn.transcript, audioUrl: null, durationSeconds: 8 },
]

const initialDrafts: Draft[] = [
  {
    id: 'd1',
    check_in_id: 'c1',
    platform: 'linkedin',
    sentences: [{ text: 'I shipped FastAPI caching.', evidence_ids: ['ev_1'], supported: true, reason: null }],
    content: 'I shipped FastAPI caching.\n\n#MakerMemo #FastAPI #BuildInPublic',
    facts_used: [checkIn.transcript],
    missing_information: [
      'What problem did this solve?',
      'What changed or got better?',
      "What's next?",
      'Fourth question should be hidden?',
    ],
    hashtags: ['#MakerMemo', '#FastAPI', '#BuildInPublic'],
    over_limit: false,
    warnings: [],
  },
]

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('DraftEditor quality features', () => {
  it('shows hashtags separately, includes them on copy, and caps follow-up questions at 3', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const onAnswerQuestions = vi.fn()

    render(
      <DraftEditor
        checkIn={checkIn}
        drafts={initialDrafts}
        receipts={receipts}
        message={null}
        onNewCheckIn={() => {}}
        projectName="MakerMemo"
        onAnswerQuestions={onAnswerQuestions}
      />,
    )

    expect(screen.getByLabelText('Hashtags').textContent).toBe('#MakerMemo #FastAPI #BuildInPublic')
    const followUp = screen.getByLabelText('Follow-up questions')
    expect(within(followUp).getByText('What problem did this solve?')).toBeTruthy()
    expect(within(followUp).getByText("What's next?")).toBeTruthy()
    expect(within(followUp).queryByText('Fourth question should be hidden?')).toBeNull()
    expect(within(followUp).getByText('Answer by recording again — your answers become new evidence.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('I shipped FastAPI caching.\n\n#MakerMemo #FastAPI #BuildInPublic'),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Record follow-up' }))
    expect(onAnswerQuestions).toHaveBeenCalledTimes(1)
  })

  it('keeps hashtags across voice edit and Undo', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        draft: {
          platform: 'linkedin',
          sentences: [{ text: 'I built FastAPI caching.', evidence_ids: ['ev_1'], supported: true, reason: null }],
          content: 'I built FastAPI caching.\n\n#MakerMemo #FastAPI #BuildInPublic',
          facts_used: [checkIn.transcript],
          missing_information: [],
          hashtags: ['#MakerMemo', '#FastAPI', '#BuildInPublic'],
          over_limit: false,
          warnings: [],
        },
        message: null,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const onDraftChange = vi.fn()
    render(
      <DraftEditor
        checkIn={checkIn}
        drafts={initialDrafts}
        receipts={receipts}
        message={null}
        onNewCheckIn={() => {}}
        onDraftChange={onDraftChange}
        projectName="MakerMemo"
      />,
    )

    fireEvent.change(document.getElementById('edit-instruction') as HTMLTextAreaElement, {
      target: { value: 'say built instead of shipped' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Apply edit' }))

    await waitFor(() => expect(screen.getByText('Edit applied')).toBeTruthy())
    const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(sentBody.hashtags).toEqual(['#MakerMemo', '#FastAPI', '#BuildInPublic'])
    expect(onDraftChange.mock.calls[0][0].hashtags).toEqual(['#MakerMemo', '#FastAPI', '#BuildInPublic'])

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(onDraftChange.mock.calls[1][0].hashtags).toEqual(['#MakerMemo', '#FastAPI', '#BuildInPublic'])
  })
})
