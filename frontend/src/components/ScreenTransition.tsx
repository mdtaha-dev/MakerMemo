import { useEffect } from 'react'
import type { ReactNode } from 'react'

/** Shows only the active screen with a quick fade-in and resets scroll on screen change. */
export default function ScreenTransition({ screenKey, children }: { screenKey: string; children: ReactNode }) {
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [screenKey])

  return (
    <div key={screenKey} className="screen-enter">
      {children}
    </div>
  )
}
