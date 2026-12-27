import AiryShell from './AiryShell'
import Dock, { type DockProps } from './Dock'

export default function CreatingDrafts({ dockProps }: { dockProps?: DockProps }) {
  return (
    <AiryShell contentClassName="max-w-lg min-h-screen flex flex-col items-center justify-center gap-9">
      <h1 className="font-geometric text-display-md-mobile sm:text-display-md text-on-surface text-center">
        Creating drafts
      </h1>

      <div className="glass-surface w-full rounded-3xl px-6 py-7 flex items-center justify-between gap-1.5 h-28" aria-label="Processing waveform">
        {[20, 40, 56, 32, 64, 48, 28, 56, 40, 64, 36, 48, 24].map((h, i) => (
          <span key={i} className={`w-1.5 rounded-full ${['bg-primary/50', 'bg-primary/75', 'bg-primary'][i % 3]} wave-bar-${(i % 6) + 1}`} style={{ height: `${h}px` }} />
        ))}
      </div>

      <ol className="glass-surface w-full rounded-3xl p-6 flex flex-col gap-4" aria-label="Draft generation steps" role="status">
        <li className="flex items-center gap-3.5">
          <span className="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check</span>
          </span>
          <span className="font-geometric text-title-sm text-on-surface">Transcribing</span>
        </li>
        <li className="flex items-center gap-3.5">
          <span className="w-7 h-7 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" aria-hidden="true" />
          </span>
          <span className="font-geometric text-title-sm text-primary">Gathering proof</span>
        </li>
        <li className="flex items-center gap-3.5">
          <span className="w-7 h-7 rounded-full bg-white/70 text-muted flex items-center justify-center shrink-0">
            <span className="w-2 h-2 rounded-full bg-muted/45" aria-hidden="true" />
          </span>
          <span className="font-geometric text-title-sm text-muted">Writing</span>
        </li>
      </ol>

      {dockProps ? <Dock {...dockProps} /> : null}
    </AiryShell>
  )
}
