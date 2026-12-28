import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export type DropdownOption = { value: string; label: string }

type Props = {
  id?: string
  value: string
  options: DropdownOption[]
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  ariaLabel?: string
}

type MenuPosition = {
  top?: number
  bottom?: number
  left: number
  width: number
  maxHeight: number
}

const TYPEAHEAD_MS = 600
const GAP_PX = 8
const DOCK_CLEARANCE_PX = 112

export default function Dropdown({ id, value, options, onChange, placeholder = 'Select an option', className = '', ariaLabel }: Props) {
  const autoId = useId()
  const triggerId = id ?? `dropdown-${autoId}`
  const listId = `${triggerId}-listbox`
  const optionId = (i: number) => `${triggerId}-option-${i}`

  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [position, setPosition] = useState<MenuPosition | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLUListElement | null>(null)
  const typeaheadRef = useRef('')
  const typeaheadTimerRef = useRef<number | null>(null)

  const selectedIndex = options.findIndex((o) => o.value === value)
  const selected = options[selectedIndex]

  const updatePosition = () => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom - GAP_PX - DOCK_CLEARANCE_PX
    const spaceAbove = rect.top - GAP_PX
    const placeBelow = spaceBelow >= spaceAbove || spaceBelow >= 200
    const maxHeight = Math.max(160, Math.min(320, placeBelow ? spaceBelow : spaceAbove))
    setPosition({
      ...(placeBelow ? { top: rect.bottom + GAP_PX } : { bottom: window.innerHeight - rect.top + GAP_PX }),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
      width: rect.width,
      maxHeight,
    })
  }

  const openMenu = (index = Math.max(0, selectedIndex)) => {
    setActiveIndex(index)
    updatePosition()
    setOpen(true)
  }

  const resetTypeahead = () => {
    typeaheadRef.current = ''
    if (typeaheadTimerRef.current) window.clearTimeout(typeaheadTimerRef.current)
  }

  const closeMenu = () => {
    resetTypeahead()
    setOpen(false)
  }

  const select = (next: string) => {
    onChange(next)
    closeMenu()
    triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      closeMenu()
    }
    const onReposition = () => updatePosition()
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('scroll', onReposition, true)
    window.addEventListener('resize', onReposition)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('scroll', onReposition, true)
      window.removeEventListener('resize', onReposition)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open) return
    const item = menuRef.current?.children[activeIndex] as HTMLElement | undefined
    if (item && typeof item.scrollIntoView === 'function') item.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open])

  useEffect(() => () => {
    if (typeaheadTimerRef.current) window.clearTimeout(typeaheadTimerRef.current)
  }, [])

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) { openMenu(); return }
      const dir = e.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((i) => (i + dir + options.length) % options.length)
    } else if (e.key === 'Home' && open) {
      e.preventDefault()
      setActiveIndex(0)
    } else if (e.key === 'End' && open) {
      e.preventDefault()
      setActiveIndex(options.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (open) select(options[activeIndex]?.value ?? value)
      else openMenu()
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      closeMenu()
    } else if (e.key === 'Tab' && open) {
      closeMenu()
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      if (!open) resetTypeahead()
      typeaheadRef.current += e.key.toLowerCase()
      if (typeaheadTimerRef.current) window.clearTimeout(typeaheadTimerRef.current)
      typeaheadTimerRef.current = window.setTimeout(() => { typeaheadRef.current = '' }, TYPEAHEAD_MS)
      const query = typeaheadRef.current
      const start = open ? (activeIndex + 1) % options.length : 0
      let match = -1
      for (let k = 0; k < options.length; k++) {
        const idx = (start + k) % options.length
        if (options[idx].label.toLowerCase().startsWith(query)) { match = idx; break }
      }
      if (match >= 0) {
        setActiveIndex(match)
        if (!open) openMenu(match)
      }
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && options[activeIndex] ? optionId(activeIndex) : undefined}
        aria-label={ariaLabel}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={onKeyDown}
        className={`form-field relative flex items-center justify-between gap-2 text-left pr-12 ${className}`}
      >
        <span className={`truncate ${selected ? 'text-on-surface' : 'text-muted/80'}`}>{selected ? selected.label : placeholder}</span>
        <span
          className={`dropdown-chevron material-symbols-outlined absolute right-4 top-1/2 -translate-y-1/2 text-[20px] text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        >
          expand_more
        </span>
      </button>

      {open && position && createPortal(
        <ul
          ref={menuRef}
          id={listId}
          role="listbox"
          aria-labelledby={triggerId}
          className="dropdown-menu dropdown-open fixed z-[45] rounded-2xl border border-white/70 p-1.5 overflow-y-auto"
          style={{ top: position.top, bottom: position.bottom, left: position.left, width: position.width, maxHeight: position.maxHeight }}
        >
          {options.map((opt, i) => {
            const isSelected = opt.value === value
            return (
              <li
                key={opt.value}
                id={optionId(i)}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(opt.value)}
                className={`min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 cursor-pointer font-geometric text-body-md transition-colors duration-100 ${
                  i === activeIndex ? 'bg-[#2438B8]/10' : ''
                } ${isSelected ? 'text-primary font-semibold' : 'text-on-surface'}`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <span className="material-symbols-outlined text-[18px] text-primary shrink-0" aria-hidden="true">check</span>}
              </li>
            )
          })}
        </ul>,
        document.body,
      )}
    </>
  )
}
