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
    <div className={`flex flex-col gap-5 ${compact ? '' : 'px-4 sm:px-8 py-6 sm:py-8'}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-headline text-headline-md text-on-receipts-well">{title}</h2>
        <span className="font-body text-body-md text-receipts-well-muted">
          {receipts.length} {receipts.length === 1 ? 'receipt' : 'receipts'}
        </span>
      </div>

      {receipts.length ? (
        <div className="flex flex-col">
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
        <div className="bg-surface/5 border border-receipts-well-muted/30 rounded p-4">
          <p className="font-body text-body-md text-on-receipts-well">
            Record a voice update to attach your first receipt. Only your real transcript appears here.
          </p>
        </div>
      )}

      {missingInformation.length > 0 && (
        <div role="alert" className="w-full flex items-start gap-3 p-4 rounded bg-recording-tint border border-border text-on-surface">
          <span className="material-symbols-outlined text-[18px] text-recording shrink-0 mt-0.5" aria-hidden="true">info</span>
          <div className="flex flex-col gap-1 flex-1">
            <span className="font-title text-title-sm text-on-surface">Missing information</span>
            <ul className="font-body text-body-md text-on-surface text-balance list-disc pl-4 flex flex-col gap-0.5">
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
