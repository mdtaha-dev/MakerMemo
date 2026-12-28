import { afterEach, describe, expect, it, vi } from 'vitest'

type MockCtx = {
  state: string
  currentTime: number
  destination: object
  resume: ReturnType<typeof vi.fn>
  createOscillator: ReturnType<typeof vi.fn>
  createGain: ReturnType<typeof vi.fn>
}

const contexts: MockCtx[] = []

function makeContext(): MockCtx {
  const ctx: MockCtx = {
    state: 'running',
    currentTime: 0,
    destination: {},
    resume: vi.fn().mockResolvedValue(undefined),
    createOscillator: vi.fn(() => ({
      type: '',
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
    createGain: vi.fn(() => ({
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
    })),
  }
  contexts.push(ctx)
  return ctx
}

async function freshSound() {
  vi.resetModules()
  return await import('./sound')
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  contexts.length = 0
  window.localStorage.clear()
})

describe('Web Audio sound pass', () => {
  it('does not create an AudioContext before a user gesture', async () => {
    const Ctx = vi.fn(makeContext)
    vi.stubGlobal('AudioContext', Ctx)
    const sound = await freshSound()
    await sound.playSound('recordStart')
    expect(Ctx).not.toHaveBeenCalled()

    sound.unlockSound()
    await sound.playSound('recordStart')
    expect(Ctx).toHaveBeenCalledTimes(1)
    expect(contexts[0].createOscillator).toHaveBeenCalledTimes(2)
  })

  it('plays short soft tones for every sound event after a gesture', async () => {
    vi.stubGlobal('AudioContext', vi.fn(makeContext))
    const sound = await freshSound()
    sound.unlockSound()
    for (const name of ['recordStart', 'recordStop', 'draftsReady', 'copy', 'error'] as const) {
      await sound.playSound(name)
    }
    expect(contexts[0].createOscillator).toHaveBeenCalledTimes(2 + 2 + 3 + 1 + 2)
    for (const result of contexts[0].createGain.mock.results) {
      const gain = result.value as { gain: { exponentialRampToValueAtTime: ReturnType<typeof vi.fn> } }
      const peak = gain.gain.exponentialRampToValueAtTime.mock.calls[0]?.[0]
      expect(peak).toBeGreaterThan(0)
      expect(peak).toBeLessThanOrEqual(0.05)
    }
  })

  it('remembers mute and stays silent while muted', async () => {
    vi.stubGlobal('AudioContext', vi.fn(makeContext))
    const sound = await freshSound()
    sound.setSoundMuted(true)
    expect(window.localStorage.getItem('makermemo_sound_muted')).toBe('1')
    await sound.playSound('copy')
    expect(contexts).toHaveLength(0)

    const reloaded = await freshSound()
    expect(reloaded.isSoundMuted()).toBe(true)
    await reloaded.playSound('copy')
    expect(contexts).toHaveLength(0)
    reloaded.setSoundMuted(false)
    await reloaded.playSound('copy')
    expect(contexts).toHaveLength(1)
  })

  it('never blocks when audio creation or resume fails', async () => {
    vi.stubGlobal('AudioContext', vi.fn(() => { throw new Error('no audio') }))
    const sound = await freshSound()
    sound.unlockSound()
    await expect(sound.playSound('recordStart')).resolves.toBeUndefined()

    const stalled: MockCtx = { ...makeContext(), state: 'suspended', resume: vi.fn(() => new Promise(() => {})) }
    vi.stubGlobal('AudioContext', vi.fn(() => stalled))
    await expect(sound.playSound('recordStart')).resolves.toBeUndefined()
  })
})
