import type { SpokenReplyState } from '../lib/spokenReply'

type Props = {
  reply: SpokenReplyState | null
  enabled: boolean
  onToggle: (next: boolean) => void
  onPlay: () => void
}

export default function SpokenReplyBar({ reply, enabled, onToggle, onPlay }: Props) {
  return (
    <div className="glass-pill rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 flex flex-wrap items-center gap-3">
        {reply && enabled ? (
          <p className="font-geometric text-body-md text-on-surface">{reply.message}</p>
        ) : (
          <p className="font-geometric text-body-md text-muted">
            {enabled ? 'Spoken replies are on.' : 'Spoken replies are off.'}
          </p>
        )}
        {reply && enabled && reply.autoplayBlocked && (
          <button
            type="button"
            onClick={onPlay}
            className="btn btn-secondary min-h-[36px] h-9 px-3.5 text-label-sm"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">play_arrow</span>
            Play
          </button>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={() => onToggle(!enabled)}
        className="btn btn-quiet min-h-[36px] h-9 px-3 text-label-sm text-on-surface whitespace-nowrap"
      >
        Spoken replies: {enabled ? 'On' : 'Off'}
      </button>
    </div>
  )
}
