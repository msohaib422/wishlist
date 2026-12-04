import { Badge } from '../ui/Badge'
import { formatPKR, formatDate, cn } from '../../lib/utils'

const STATUS_META = {
  awaiting_payment: { label: 'Awaiting payment', tone: 'warning' },
  verification_pending: { label: 'Verification pending', tone: 'info' },
  verified: { label: 'Verified', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
}

export function AdvancePaymentStatus({ status, className }) {
  const meta = STATUS_META[status] || { label: status || 'Unknown', tone: 'muted' }
  return <Badge tone={meta.tone} className={cn('rounded-md', className)}>{meta.label}</Badge>
}

function Row({ label, value, className }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-4 py-1.5', className)}>
      <span className="text-[11px] text-muted">{label}</span>
      <span className="text-right text-[12px] font-semibold text-ink tabular-nums">{value}</span>
    </div>
  )
}

function Field({ label, value, mono }) {
  return (
    <div className="min-w-0 border-t border-line pt-2">
      <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className={cn('mt-1 break-words text-[12px] font-semibold text-ink', mono && 'font-mono text-[11px]')}>{value || '—'}</p>
    </div>
  )
}

/**
 * Print-like, premium invoice document. Purely presentational: every value
 * comes from the immutable invoice snapshot returned by the API.
 */
export default function AdvanceInvoiceDocument({ invoice }) {
  if (!invoice) return null
  const s = invoice.snapshots || {}
  const bank = s.dealer?.bank || {}
  const vehicle = [s.vehicle?.manufacturer, s.vehicle?.model, s.vehicle?.variant].filter(Boolean).join(' ')
  const address = s.dealer?.address

  return (
    <div className="advance-invoice-document mx-auto w-full max-w-[860px] overflow-hidden rounded-lg border border-line bg-white text-ink shadow-soft">
      {/* Masthead */}
      <div className="relative bg-ink px-6 py-6 text-white sm:px-9 sm:py-7">
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-accent" />
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="text-[22px] font-extrabold leading-none tracking-[0.16em] sm:text-[26px]">WISHLIST</p>
            <p className="mt-2 text-[9px] font-medium uppercase tracking-[0.2em] text-white/60">Group buying · Automotive marketplace</p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-accent">Advance payment invoice</p>
            <p className="mt-2 font-mono text-sm font-bold tracking-wide sm:text-base">{invoice.invoiceNumber}</p>
            <p className="mt-1 text-[11px] text-white/60">Issued {formatDate(invoice.issuedAt || invoice.createdAt)}</p>
            <div className="mt-2 sm:flex sm:justify-end"><AdvancePaymentStatus status={invoice.paymentStatus} /></div>
          </div>
        </div>
      </div>

      <div className="px-6 py-6 sm:px-9 sm:py-8">
        {/* Parties */}
        <div className="grid gap-6 sm:grid-cols-2">
          <section>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-accent-dark">Issued by / Pay to</p>
            <h3 className="mt-2 text-[15px] font-extrabold">{s.dealer?.businessName || 'Dealer'}</h3>
            <div className="mt-2 space-y-0.5 text-[11px] text-muted">
              {s.dealer?.businessType && <p>{s.dealer.businessType}</p>}
              {s.dealer?.gstin && <p>GSTIN: {s.dealer.gstin}</p>}
              {s.dealer?.phone && <p>{s.dealer.phone}</p>}
              {s.dealer?.email && <p className="break-all">{s.dealer.email}</p>}
              {address && <p className="leading-relaxed">{address}</p>}
            </div>
          </section>
          <section className="sm:pl-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-accent-dark">Billed to</p>
            <h3 className="mt-2 text-[15px] font-extrabold">{s.buyer?.name || 'Buyer'}</h3>
            <div className="mt-2 space-y-0.5 text-[11px] text-muted">
              {s.buyer?.email && <p className="break-all">{s.buyer.email}</p>}
              {s.group?.title && <p>Group: {s.group.title}</p>}
            </div>
          </section>
        </div>

        <div className="my-6 border-t border-line" />

        {/* References */}
        <div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4">
          <Field label="Purchase" value={String(invoice.purchase || '').slice(-10).toUpperCase()} mono />
          <Field label="Group" value={String(invoice.group || '').slice(-10).toUpperCase()} mono />
          <Field label="Vehicle" value={vehicle} />
          <Field label="Currency" value={invoice.currency || 'PKR'} />
        </div>

        {/* Financial summary */}
        <section className="mt-8">
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.16em]">Payment summary</h3>
          <div className="overflow-hidden rounded-xl border border-line">
            <div className="grid grid-cols-[1fr_auto] border-b border-line bg-canvas/70 px-4 py-2.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Description</span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Amount</span>
            </div>
            <div className="px-4 py-2">
              <Row label="Original vehicle price" value={formatPKR(invoice.originalPrice)} />
              <Row label="Advance percentage applied" value={`${Number(invoice.advancePercent)}%`} />
            </div>
            <div className="mx-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/40 bg-accent/10 px-4 py-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-accent-dark">Advance payment due</p>
                <p className="mt-1 text-[11px] text-muted">Payable before vehicle handover</p>
              </div>
              <p className="text-xl font-extrabold tracking-tight text-ink tabular-nums sm:text-2xl">{formatPKR(invoice.advanceAmount)}</p>
            </div>
            <div className="px-4 py-3">
              <Row label="Remaining vehicle balance" value={formatPKR(invoice.remainingBalance)} className="font-semibold" />
              <p className="mt-1 text-[10px] leading-relaxed text-muted">The remaining balance is shown for information only. No final payment is collected at this stage.</p>
            </div>
          </div>
        </section>

        {/* Bank transfer details */}
        <section className="mt-7">
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.16em]">Bank transfer details</h3>
          <div className="rounded-xl border border-line bg-canvas/50 p-4 sm:p-5">
            <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <Field label="Bank name" value={bank.bankName} />
              <Field label="Account holder name" value={bank.accountHolderName} />
              <Field label="Account number" value={bank.accountNumber} mono />
              <Field label="IBAN (optional)" value={bank.iban} mono />
            </div>
            <div className="mt-4 border-t border-line pt-4">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted">Payment instructions</p>
              <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed text-ink">{bank.paymentInstructions || 'Transfer the advance amount to the account above and quote the invoice number as your reference.'}</p>
            </div>
          </div>
        </section>

        {/* Footer */}
        <div className="mt-8 border-t border-line pt-4">
          <p className="text-[10px] leading-relaxed text-muted">
            This is a snapshot document. The dealer&apos;s bank details, percentage and amounts are fixed at the time of issue and are never recalculated.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted">
            <p className="font-semibold">Issued by Wishlist · Authorized dealer document</p>
            <p className="font-mono">{invoice.invoiceNumber}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
