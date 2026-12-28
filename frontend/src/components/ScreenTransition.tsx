import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

type Outgoing = { key: string; node: ReactNode }

/** Cross-fades and slides between keyed screens using transform + opacity only. */
export default function ScreenTransition({ screenKey, children }: { screenKey: string; children: ReactNode }) {
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null)
  const prevKey = useRef(screenKey)
  const prevNode = useRef(children)

  useEffect(() => {
    if (prevKey.current !== screenKey) {
      setOutgoing({ key: prevKey.current, node: prevNode.current })
      prevKey.current = screenKey
      const t = window.setTimeout(() => setOutgoing(null), 240)
      prevNode.current = children
      return () => window.clearTimeout(t)
    }
    prevNode.current = children
  }, [screenKey, children])

  return (
    <div className="relative">
      {outgoing && (
        <div key={`out-${outgoing.key}`} className="screen-exit pointer-events-none absolute inset-x-0 top-0" aria-hidden="true">
          {outgoing.node}
        </div>
      )}
      <div key={screenKey} className="screen-enter">
        {children}
      </div>
    </div>
  )
}
