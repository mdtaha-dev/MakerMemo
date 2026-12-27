import ProofReceipt from './ProofReceipt'
import type { Receipt } from '../types'

type Props = {
  receipts: Receipt[]
  selectedNumber: number | null
  onSelect: (number: number) => void
  missingInformation?: string[]
  title?: string
  compact?: boolean
}

export default function ProofPanel({
  receipts,
  selectedNumber,
  onSelect,
  missingInformation = [],
  title = 'Proof',
  compact = false,
}: Props) {
  return (
    <div className={`flex flex-col gap-5 ${compact ? '' : ''}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-geometric text-headline-md text-on-surface">{title}</h2>
        <span className="font-geometric text-body-md text-muted">
          {receipts.length} {receipts.length === 1 ? 'receipt' : 'receipts'}
        </span>
      </div>

      {receipts.length ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {receipts.map((receipt, i) => (
            <ProofReceipt
              key={receipt.id}
              receipt={receipt}
              index={i}
              selected={selectedNumber === receipt.number}
              onSelect={() => onSelect(receipt.number)}
            />
          ))}
        </div>
      ) : (
        <div className="glass-soft rounded-3xl p-5">
          <p className="font-geometric text-body-md text-muted">
            Record a voice update to attach your first receipt. Only your real transcript appears here.
          </p>
        </div>
      )}

      {missingInformation.length > 0 && (
        <div role="alert" className="w-full flex items-start gap-3 p-4 rounded-2xl bg-recording-tint border border-recording/20 text-on-surface">
          <span className="material-symbols-outlined text-[18px] text-recording shrink-0 mt-0.5" aria-hidden="true">info</span>
          <div className="flex flex-col gap-1 flex-1">
            <span className="font-geometric text-title-sm text-on-surface">Missing information</span>
            <ul className="font-geometric text-body-md text-on-surface text-balance list-disc pl-4 flex flex-col gap-0.5">
              {missingInformation.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}
