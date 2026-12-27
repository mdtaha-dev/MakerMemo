export type DockItem = 'new' | 'history' | 'preferences'
export type DockProps = {
  active: DockItem
  onNew: () => void
  onHistory: () => void
  onPreferences: () => void
  showHistory?: boolean
  showPreferences?: boolean
}

export default function Dock({ active, onNew, onHistory, onPreferences, showHistory = true, showPreferences = true }: DockProps) {
  const base = 'px-5 sm:px-6 py-2.5 rounded-full font-geometric text-label-lg transition-colors duration-100'
  const on = 'bg-primary text-on-primary shadow-md'
  const off = 'text-on-surface hover:bg-white/60'
  return (
    <nav className="fixed bottom-6 sm:bottom-7 inset-x-0 z-30 flex justify-center px-4" aria-label="Primary navigation">
      <div className="glass-pill p-1.5 rounded-full inline-flex items-center gap-1">
        <button type="button" aria-current={active === 'new' ? 'page' : undefined} onClick={onNew} className={`${base} ${active === 'new' ? on : off}`}>
          New
        </button>
        {showHistory && (
          <button type="button" aria-current={active === 'history' ? 'page' : undefined} onClick={onHistory} className={`${base} ${active === 'history' ? on : off}`}>
            History
          </button>
        )}
        {showPreferences && (
          <button type="button" aria-current={active === 'preferences' ? 'page' : undefined} onClick={onPreferences} className={`${base} ${active === 'preferences' ? on : off}`}>
            Preferences
          </button>
        )}
      </div>
    </nav>
  )
}
