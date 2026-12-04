import { formatINR } from '../../../lib/utils'

export const OFFER_STATUSES = ['active', 'selected', 'not_selected', 'withdrawn', 'expired']

export const STATUS_INFO = {
  active: { label: 'Active', tone: 'success', description: 'Your quotation is open and under consideration by the group.' },
  selected: { label: 'Selected', tone: 'accent', description: 'The group selected your quotation. The purchase workflow now continues from this offer.' },
  not_selected: { label: 'Not Selected', tone: 'muted', description: 'The group chose another quotation. Your submission and its history remain preserved.' },
  withdrawn: { label: 'Withdrawn', tone: 'danger', description: 'You withdrew this quotation. It is no longer visible to the group.' },
  expired: { label: 'Expired', tone: 'warning', description: 'The quotation validity period ended before a decision was made.' },
}

export const CLOSED_GROUP_STATUSES = ['cancelled', 'completed', 'no_deal', 'expired']

export function currentVersion(offer) {
  return (Number(offer?.revisionCount) || 0) + 1
}

/** Mirrors offer.controller.revise — the backend remains authoritative. */
export function revisionRule(offer) {
  if (!offer) return { allowed: false, reason: '' }
  if (!['active', 'expired'].includes(offer.status)) {
    return { allowed: false, reason: `A ${STATUS_INFO[offer.status]?.label?.toLowerCase() || offer.status} quotation cannot be revised.` }
  }
  const group = offer.group || {}
  if (group.isDeleted) return { allowed: false, reason: 'This group is no longer active.' }
  if (group.status !== 'locked') return { allowed: false, reason: 'The quotation window is closed for this group.' }
  if (!group.quoteDeadline || new Date(group.quoteDeadline).getTime() <= Date.now()) {
    return { allowed: false, reason: 'The quotation window has closed.' }
  }
  return { allowed: true, reason: '' }
}

/** Mirrors offer.controller.withdraw. */
export function withdrawalRule(offer) {
  if (!offer) return { allowed: false, reason: '' }
  if (!['active', 'expired'].includes(offer.status)) {
    return { allowed: false, reason: `A ${STATUS_INFO[offer.status]?.label?.toLowerCase() || offer.status} quotation cannot be withdrawn.` }
  }
  const group = offer.group || {}
  if (group.isDeleted || CLOSED_GROUP_STATUSES.includes(group.status)) {
    return { allowed: false, reason: 'This group is closed; quotations cannot be modified.' }
  }
  return { allowed: true, reason: '' }
}

/** Never relabel another currency as PKR. */
export function quotationMoney(value, currency = 'PKR') {
  const amount = Number(value || 0)
  if (currency === 'PKR') return formatINR(amount, true)
  return `${currency} ${amount.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function quotationMoneyExact(value, currency = 'PKR') {
  const amount = Number(value || 0)
  if (currency === 'PKR') return formatINR(amount)
  return `${currency} ${amount.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function groupReference(id) {
  return id ? `EG-${String(id).slice(-6).toUpperCase()}` : '—'
}

export function Section({ icon: Icon, title, action, children }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {Icon && <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent/15 text-accent-dark"><Icon className="h-4 w-4" /></span>}
          <h4 className="text-xs font-extrabold uppercase tracking-wide text-ink">{title}</h4>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Field({ label, value, className, children }) {
  return (
    <div className={className}>
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</p>
      {children || <p className="mt-0.5 break-words text-xs font-semibold text-ink">{value === 0 || value === '0' ? '0' : value || '—'}</p>}
    </div>
  )
}

export function FieldGrid({ children, cols = 3 }) {
  return <div className={`grid grid-cols-2 gap-x-4 gap-y-3 ${cols === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>{children}</div>
}

export function BreakdownRow({ label, value, strong, muted }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-1.5 ${strong ? 'border-t border-line pt-3' : ''}`}>
      <span className={`text-xs ${muted ? 'text-muted' : 'text-ink-soft'}`}>{label}</span>
      <span className={`${strong ? 'text-sm font-extrabold' : 'text-xs font-semibold'} text-ink`}>{value}</span>
    </div>
  )
}
