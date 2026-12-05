import { Fragment } from 'react'
import { Check, Clock } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * Short display labels keep all eight statuses on one compact horizontal line.
 * The full backend label remains available as a tooltip/title.
 */
const SHORT_LABELS = {
  purchase_initialized: 'Initiated',
  advance_payment_pending: 'Advance',
  evidence_submitted: 'Evidence',
  advance_payment_verified: 'Verified',
  agreement_generated: 'Agreement',
  awaiting_vehicle_collection: 'Collection',
  vehicle_delivered: 'Delivered',
  purchase_completed: 'Completed',
}

/**
 * Timeline derived entirely from the backend `purchase.progress` model.
 * Used by both buyer and dealer views so the two dashboards cannot disagree.
 */
export default function PurchaseProgress({ purchase, compact = false }) {
  const progress = purchase?.progress
  const steps = progress?.steps || []
  if (!steps.length) return null

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wide text-muted">
          {progress.cancelled ? 'Cancelled' : progress.lastCompletedLabel}
        </span>
        <span className="text-[10px] text-muted">
          {progress.completedCount}/{progress.total} steps
        </span>
        <div className="flex items-center gap-1">
          {steps.map((step) => (
            <span
              key={step.key}
              title={step.label}
              className={cn('h-1.5 w-4 rounded-full', step.complete ? 'bg-success' : 'bg-line')}
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="w-full overflow-x-auto pb-1">
      <div className="flex min-w-[520px] items-start sm:min-w-0">
        {steps.map((step, i) => {
          const next = steps[i + 1]
          const connected = step.complete && next?.complete
          return (
            <Fragment key={step.key}>
              <div className="flex min-w-0 flex-1 flex-col items-center text-center" title={step.label}>
                <span
                  className={cn(
                    'grid h-5 w-5 shrink-0 place-items-center rounded-full border text-white',
                    step.complete
                      ? 'border-success bg-success'
                      : !progress.cancelled && step.key === progress.currentKey
                        ? 'border-accent bg-accent'
                        : 'border-line bg-surface text-muted'
                  )}
                >
                  {step.complete ? (
                    <Check className="h-3 w-3" strokeWidth={3} />
                  ) : !progress.cancelled && step.key === progress.currentKey ? (
                    <Clock className="h-3 w-3" />
                  ) : (
                    <span className="h-1 w-1 rounded-full bg-current" />
                  )}
                </span>
                <p className="mt-1.5 w-full break-words text-[9px] font-semibold leading-tight text-ink sm:text-[10px]">
                  {SHORT_LABELS[step.key] || step.label}
                </p>
              </div>
              {next && (
                <span
                  aria-hidden="true"
                  className={cn('mt-2.5 h-px w-3 shrink-0 sm:w-5', connected ? 'bg-success' : 'bg-line')}
                />
              )}
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}
