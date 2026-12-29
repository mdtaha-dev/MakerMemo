import { afterEach, describe, expect, it, vi } from 'vitest'

async function freshSpoken() {
  vi.resetModules()
  return await import('./spokenReply')
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  window.localStorage.clear()
})

describe('spokenReply helper', () => {
  it('defaults to off, remembers on, and skips the API when off', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ message: 'Your drafts are ready.', audio: 'UklGRg==', content_type: 'audio/wav' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const spoken = await freshSpoken()
    expect(spoken.isSpokenRepliesEnabled()).toBe(false)
    expect(await spoken.fetchSpokenReply('drafts_ready', 'english')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    spoken.setSpokenRepliesEnabled(true)
    expect(window.localStorage.getItem('makermemo_spoken_replies')).toBe('1')
    const result = await spoken.fetchSpokenReply('drafts_ready', 'english')
    expect(result?.message).toBe('Your drafts are ready.')
    expect(fetchMock).toHaveBeenCalledWith('/api/voice/speak', expect.objectContaining({ method: 'POST' }))

    const reloaded = await freshSpoken()
    expect(reloaded.isSpokenRepliesEnabled()).toBe(true)
    reloaded.setSpokenRepliesEnabled(false)
    expect(window.localStorage.getItem('makermemo_spoken_replies')).toBe('0')
  })

  it('returns blocked when autoplay is rejected and never throws', async () => {
    const fakeAudio = {
      play: vi.fn().mockRejectedValue(new DOMException('blocked', 'NotAllowedError')),
      pause: vi.fn(),
      addEventListener: vi.fn(),
      currentTime: 0,
    }
    vi.stubGlobal('Audio', vi.fn(() => fakeAudio))

    const spoken = await freshSpoken()
    spoken.setSpokenRepliesEnabled(true)
    expect(await spoken.playSpokenAudio('UklGRg==', 'audio/wav')).toBe('blocked')
  })

  it('stops active audio when stopSpokenReply is called', async () => {
    const fakeAudio = {
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      addEventListener: vi.fn(),
      currentTime: 1,
    }
    vi.stubGlobal('Audio', vi.fn(() => fakeAudio))

    const spoken = await freshSpoken()
    spoken.setSpokenRepliesEnabled(true)
    expect(await spoken.playSpokenAudio('UklGRg==', 'audio/wav')).toBe('playing')
    spoken.stopSpokenReply()
    expect(fakeAudio.pause).toHaveBeenCalledTimes(1)
    expect(fakeAudio.currentTime).toBe(0)
  })
})
