import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import VoiceRecorder from './VoiceRecorder'

class FakeMediaRecorder {
  static isTypeSupported = () => true
  state: 'inactive' | 'recording' = 'inactive'
  mimeType = 'audio/webm;codecs=opus'
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  onerror: (() => void) | null = null

  start() {
    this.state = 'recording'
    this.ondataavailable?.({ data: new Blob(['audio']) })
  }
  stop() {
    this.state = 'inactive'
    this.onstop?.()
  }
}

beforeEach(() => {
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) },
  })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ transcript: 'Shipped the fix.' }) }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function setup() {
  return render(
    <VoiceRecorder
      onTranscribed={vi.fn()}
      onAudioReady={vi.fn()}
      onTypeInstead={vi.fn()}
      transcriptFocusRef={createRef<HTMLTextAreaElement>()}
    />,
  )
}

describe('VoiceRecorder reskin behavior', () => {
  it('shows a 30-second limit, live waveform and Stop / Cancel controls', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Record update' }))

    await waitFor(() => expect(screen.getByText('Listening')).toBeTruthy())
    expect(screen.getByText('of 00:30')).toBeTruthy()
    expect(screen.getByLabelText('Live audio waveform')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()
  })

  it('Cancel discards audio without uploading', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Record update' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Record update' })).toBeTruthy())
    expect(fetch).not.toHaveBeenCalled()
  })

  it('Stop uploads the recording for transcription', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Record update' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/voice/transcribe', expect.objectContaining({ method: 'POST' })))
  })
})
