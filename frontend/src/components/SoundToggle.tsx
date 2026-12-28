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
      className="btn btn-secondary w-11 h-11 p-0"
    >
      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
        {muted ? 'volume_off' : 'volume_up'}
      </span>
    </button>
  )
}
