import type { ReactNode } from 'react'

type Props = {
  section: 'New check-in' | 'Draft editor'
  right?: ReactNode
}

export default function Header({ section, right }: Props) {
  return (
    <header className="bg-surface border-b border-border shrink-0">
      <div className="w-full px-4 sm:px-8 py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded bg-primary text-on-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[16px] sm:text-[18px]" aria-hidden="true">mic</span>
          </div>
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="font-headline text-title-sm sm:text-headline-md text-on-surface">MakerMemo</span>
            <span className="font-body text-body-md text-muted">{section}</span>
          </div>
        </div>
        {right}
      </div>
    </header>
  )
}
