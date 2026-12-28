export type SoundName = 'recordStart' | 'recordStop' | 'draftsReady' | 'copy' | 'error'

type Tone = { freq: number; start: number; duration: number; endFreq?: number; gain?: number }

const SOUNDS: Record<SoundName, Tone[]> = {
  recordStart: [
    { freq: 440, start: 0, duration: 70, gain: 0.045 },
    { freq: 620, start: 75, duration: 80, gain: 0.045 },
  ],
  recordStop: [
    { freq: 620, start: 0, duration: 70, gain: 0.045 },
    { freq: 440, start: 75, duration: 90, gain: 0.04 },
  ],
  draftsReady: [
    { freq: 523, start: 0, duration: 100, gain: 0.04 },
    { freq: 659, start: 90, duration: 100, gain: 0.04 },
    { freq: 784, start: 180, duration: 130, gain: 0.038 },
  ],
  copy: [{ freq: 880, start: 0, duration: 90, gain: 0.038 }],
  error: [
    { freq: 330, start: 0, duration: 110, gain: 0.038 },
    { freq: 262, start: 120, duration: 130, gain: 0.034 },
  ],
}

let context: AudioContext | null = null
let unlocked = false
let gestureSeen = false
let recordingActive = false
let activeToneEnd = 0

/** Called by VoiceRecorder so UI tones never play while recording is active. */
export function setRecordingActive(active: boolean): void {
  recordingActive = active
}

export function isRecordingActive(): boolean {
  return recordingActive
}

/** Resolves once any currently playing UI tone has finished. */
export async function waitForActiveTone(): Promise<void> {
  const remaining = activeToneEnd - Date.now()
  if (remaining > 0) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, remaining))
  }
}

/** Called from a user gesture (tap/click) so no AudioContext exists before one. */
export function unlockSound(): void {
  gestureSeen = true
  ensureContext()
}

function ensureContext(): AudioContext | null {
  if (!gestureSeen) return null
  if (context) {
    if (context.state === 'suspended') void context.resume().catch(() => {})
    return context
  }
  const Ctx = window.AudioContext || (window as any).webkitAudioContext
  if (!Ctx) return null
  try {
    context = new Ctx()
    return context
  } catch {
    return null
  }
}

/** Install once on mount; unlocks audio on the first user tap/keypress. */
export function installSoundUnlock(): () => void {
  if (unlocked) return () => {}
  unlocked = true
  const unlock = () => unlockSound()
  window.addEventListener('pointerdown', unlock, { once: true, passive: true })
  window.addEventListener('keydown', unlock, { once: true })
  return () => {
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
    unlocked = false
  }
}

/**
 * Plays a short, soft synthesized tone. Always plays after a user gesture,
 * except never during active recording. Resolves after the tone finishes so
 * callers can await `recordStart` before opening the mic or avoid overlapping
 * spoken replies. Never throws and never blocks the UI.
 */
export async function playSound(name: SoundName): Promise<void> {
  if (recordingActive) return
  const ctx = ensureContext()
  if (!ctx) return
  const tones = SOUNDS[name]
  const lastEnd = tones.reduce((max, t) => Math.max(max, t.start + t.duration), 0)

  try {
    // A stalled resume must never hold up callers (e.g. opening the mic).
    if (ctx.state === 'suspended') {
      await Promise.race([
        ctx.resume().catch(() => {}),
        new Promise<void>((resolve) => window.setTimeout(resolve, 80)),
      ])
    }
    const now = ctx.currentTime + 0.01
    activeToneEnd = Math.max(activeToneEnd, Date.now() + lastEnd + 40)
    for (const tone of tones) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      const t0 = now + tone.start / 1000
      const t1 = t0 + tone.duration / 1000
      osc.frequency.setValueAtTime(tone.freq, t0)
      if (tone.endFreq) osc.frequency.exponentialRampToValueAtTime(tone.endFreq, t1)
      const peak = tone.gain ?? 0.04
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, t1)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t1 + 0.01)
    }
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, lastEnd + 40)
    })
  } catch {
    // Audio failures must never block the UI.
  }
}
