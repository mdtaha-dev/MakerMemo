import { useEffect, useState } from 'react'

const SEEN_KEY = 'makermemo_opening_seen_v2'

type Props = {
  onDone: () => void
}

export default function OpeningSequence({ onDone }: Props) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (sessionStorage.getItem(SEEN_KEY) === '1') {
      onDone()
      return
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setVisible(true)
    if (reduce) {
      sessionStorage.setItem(SEEN_KEY, '1')
      onDone()
      return
    }
    const t = window.setTimeout(() => {
      sessionStorage.setItem(SEEN_KEY, '1')
      onDone()
    }, 1700)
    return () => window.clearTimeout(t)
  }, [onDone])

  if (!visible) return null

  const skip = () => {
    sessionStorage.setItem(SEEN_KEY, '1')
    onDone()
  }

  return (
    <div className="fixed inset-0 z-50 airy-gradient flex items-center justify-center px-6" role="dialog" aria-label="MakerMemo opening">
      <button
        type="button"
        onClick={skip}
        className="absolute top-6 right-6 glass-pill px-4 py-2 rounded-full font-geometric text-label-lg text-on-surface"
      >
        Skip
      </button>
      <div className="text-center flex flex-col items-center gap-10 max-w-3xl opening-sequence">
        <p className="font-geometric text-label-lg text-primary/80 tracking-[0.18em] uppercase">MakerMemo</p>
        <h1 className="font-geometric text-display-lg-mobile sm:text-display-lg text-on-surface text-balance">
          Say what you built
        </h1>
        <div className="flex items-center justify-center gap-4 sm:gap-8 w-full" aria-hidden="true">
          <div className="flex items-center gap-1.5 sm:gap-2 h-16 sm:h-20">
            {[5,9,14,8,16,10,6,12].map((h, i) => <span key={i} className={`w-1 rounded-full bg-primary/55 wave-bar-${(i % 6) + 1}`} style={{ height: `${h * 4}px` }} />)}
          </div>
          <div className="relative flex items-center justify-center mx-2 sm:mx-4">
            <div className="mic-ring-outer absolute w-36 h-36 sm:w-48 sm:h-48 rounded-full bg-surface/55" />
            <div className="mic-ring-inner absolute w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-surface/80" />
            <div className="relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-primary text-on-primary soft-mic-shadow flex items-center justify-center">
              <span className="material-symbols-outlined text-[36px] sm:text-[42px]">mic</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 h-16 sm:h-20">
            {[12,6,10,16,8,14,9,5].map((h, i) => <span key={i} className={`w-1 rounded-full bg-primary/55 wave-bar-${((i + 2) % 6) + 1}`} style={{ height: `${h * 4}px` }} />)}
          </div>
        </div>
        <p className="font-geometric text-body-lg text-muted">Turn real work into drafts you can trust.</p>
      </div>
    </div>
  )
}
