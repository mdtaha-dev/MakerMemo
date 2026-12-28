import { useState } from 'react'
import { isSoundMuted, setSoundMuted, unlockSound } from '../lib/sound'

export default function SoundToggle() {
  const [muted, setMuted] = useState(() => isSoundMuted())

  const toggle = () => {
    unlockSound()
    const next = !muted
    setSoundMuted(next)
    setMuted(next)
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
      aria-pressed={muted}
      title={muted ? 'Unmute sounds' : 'Mute sounds'}
      className="fixed bottom-24 right-4 sm:bottom-7 sm:right-6 z-40 w-10 h-10 rounded-full glass-pill inline-flex items-center justify-center text-on-surface active:scale-90 transition-transform duration-150"
    >
      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
        {muted ? 'volume_off' : 'volume_up'}
      </span>
    </button>
  )
}
