export type DockItem = 'new' | 'history' | 'preferences'
export type DockProps = {
  active: DockItem
  onNew: () => void
  onHistory: () => void
  onPreferences: () => void
  showHistory?: boolean
  showPreferences?: boolean
}

const GAP_PX = 4

export default function Dock({ active, onNew, onHistory, onPreferences, showHistory = true, showPreferences = true }: DockProps) {
  const items: { key: DockItem; label: string; onClick: () => void }[] = [
    { key: 'new', label: 'New', onClick: onNew },
    ...(showHistory ? [{ key: 'history' as const, label: 'History', onClick: onHistory }] : []),
    ...(showPreferences ? [{ key: 'preferences' as const, label: 'Preferences', onClick: onPreferences }] : []),
  ]
  const count = items.length
  const activeIndex = Math.max(0, items.findIndex((item) => item.key === active))

  return (
    <nav className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] sm:bottom-[calc(1.75rem+env(safe-area-inset-bottom))] inset-x-0 z-30 flex justify-center px-4" aria-label="Primary navigation">
      <div className="liquid-glass p-1.5 rounded-full">
        <div
          className="relative grid gap-1"
          style={{ gridTemplateColumns: `repeat(${count}, minmax(5.5rem, 1fr))` }}
        >
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            <span
              className="dock-indicator absolute top-0 bottom-0 left-0"
              style={{
                width: `calc((100% - ${(count - 1) * GAP_PX}px) / ${count})`,
                transform: `translateX(calc(${activeIndex} * (100% + ${GAP_PX}px)))`,
              }}
            >
              <span key={active} className="dock-droplet glass-droplet absolute inset-0 rounded-full" />
            </span>
          </div>
          {items.map((item) => {
            const isActive = item.key === active
            return (
              <button
                key={item.key}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={item.onClick}
                className={`relative z-10 w-full min-h-[44px] px-3 rounded-full font-geometric text-label-lg text-center transition-colors duration-200 ${
                  isActive ? 'text-white' : 'text-[#172033] hover:bg-white/25'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </div>
    </nav>
  )
}
