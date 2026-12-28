import { isRecordingActive, waitForActiveTone } from './sound'
import type { Language, SpeakKey, SpeakResponse } from '../types'

export const SPOKEN_REPLIES_KEY = 'makermemo_spoken_replies'

export type SpokenReplyState = {
  key: SpeakKey
  language: Language
  message: string
  audio: string
  contentType: string
  autoplayBlocked: boolean
}

let activeAudio: HTMLAudioElement | null = null

export function isSpokenRepliesEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SPOKEN_REPLIES_KEY)
    if (raw === null) return true
    return raw !== '0'
  } catch {
    return true
  }
}

export function setSpokenRepliesEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SPOKEN_REPLIES_KEY, enabled ? '1' : '0')
  } catch {
    // Storage may be unavailable; caller still updates in-memory state.
  }
  if (!enabled) stopSpokenReply()
}

export function stopSpokenReply(): void {
  if (activeAudio) {
    try {
      activeAudio.pause()
      activeAudio.currentTime = 0
    } catch {
      // Ignore playback stop failures.
    }
    activeAudio = null
  }
}

export async function fetchSpokenReply(
  key: SpeakKey,
  language: Language,
): Promise<SpeakResponse | null> {
  if (!isSpokenRepliesEnabled()) return null
  try {
    const res = await fetch('/api/voice/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, language }),
    })
    if (!res.ok) return null
    const body = await res.json().catch(() => null)
    if (
      !body ||
      typeof body.message !== 'string' ||
      typeof body.audio !== 'string' ||
      !body.audio.trim()
    ) {
      return null
    }
    return {
      message: body.message,
      audio: body.audio,
      content_type: typeof body.content_type === 'string' ? body.content_type : 'audio/wav',
    }
  } catch {
    return null
  }
}

/**
 * Plays a base64 WAV spoken reply after any UI tone finishes.
 * Never overlaps tones or starts while recording. Returns 'blocked' if the
 * browser rejects autoplay so the UI can show a manual Play button.
 */
export async function playSpokenAudio(
  audioBase64: string,
  contentType = 'audio/wav',
): Promise<'playing' | 'blocked' | 'skipped'> {
  stopSpokenReply()
  await waitForActiveTone()
  if (isRecordingActive() || !isSpokenRepliesEnabled()) return 'skipped'
  if (typeof Audio === 'undefined') return 'blocked'

  try {
    const audio = new Audio(`data:${contentType};base64,${audioBase64}`)
    activeAudio = audio
    const clear = () => {
      if (activeAudio === audio) activeAudio = null
    }
    audio.addEventListener('ended', clear, { once: true })
    audio.addEventListener('error', clear, { once: true })
    await audio.play()
    return 'playing'
  } catch {
    activeAudio = null
    return 'blocked'
  }
}
