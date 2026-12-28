import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  className?: string
  contentClassName?: string
}

export default function AiryShell({ children, className = '', contentClassName = '' }: Props) {
  return (
    <div className={`min-h-screen airy-gradient text-on-surface font-geometric ${className}`}>
      <div className={`mx-auto w-full max-w-6xl px-4 sm:px-8 pt-6 sm:pt-10 pb-[calc(10rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))] ${contentClassName}`}>
        {children}
      </div>
    </div>
  )
}
