const STATUS_META = {
  initiated: { label: 'Initiated', tone: 'neutral' },
  pending_dealer_confirmation: { label: 'Awaiting dealer', tone: 'amber' },
  confirmed: { label: 'Confirmed', tone: 'blue' },
  evidence_submitted: { label: 'Evidence submitted', tone: 'blue' },
  under_verification: { label: 'Under verification', tone: 'amber' },
  verified: { label: 'Verified', tone: 'green' },
  completed: { label: 'Completed', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'red' },
}

const TONE_CLASS = {
  neutral: 'border-line bg-canvas text-ink-soft',
  amber: 'border-amber-300 bg-amber-50 text-amber-800',
  blue: 'border-sky-200 bg-sky-50 text-sky-800',
  green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  red: 'border-red-200 bg-red-50 text-red-700',
}

const DOCUMENT_LABEL = {
  sales_receipt: 'Sales receipt',
  payment_receipt: 'Payment receipt',
  bank_transfer: 'Bank transfer proof',
  delivery_document: 'Delivery document',
  signed_agreement: 'Signed agreement',
  other: 'Supporting document',
}

export const STATUS_OPTIONS = Object.entries(STATUS_META).map(([value, meta]) => ({ value, label: meta.label }))

export function PurchaseStatus({ status, className = '' }) {
  const meta = STATUS_META[status] || { label: status || 'Unknown', tone: 'neutral' }
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${TONE_CLASS[meta.tone]} ${className}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {meta.label}
    </span>
  )
}

export function statusLabel(status) {
  return STATUS_META[status]?.label || status || 'Unknown'
}

export function documentLabel(type) {
  return DOCUMENT_LABEL[type] || 'Supporting document'
}

import { formatPKR, CURRENCY } from '../../../lib/utils'

export function Money({ value, currency = CURRENCY.code, className = '' }) {
  const code = currency || CURRENCY.code
  const amount = Number(value || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  // Never relabel a legacy non-PKR amount as rupees.
  return <span className={`tabular-nums ${className}`}>{code === CURRENCY.code ? `Rs. ${amount}` : `${code} ${amount}`}</span>
}

export function Field({ label, children, className = '' }) {
  return (
    <div className={`min-w-0 border-t border-line pt-3 ${className}`}>
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</p>
      <div className="mt-1 break-words text-[13px] font-medium text-ink">{children ?? '—'}</div>
    </div>
  )
}

export function Block({ title, note, children, className = '' }) {
  return (
    <section className={`overflow-hidden rounded-xl border border-line bg-surface ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas/50 px-4 py-2.5">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-soft">{title}</h3>
        {note && <span className="text-[10px] text-muted">{note}</span>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  )
}
