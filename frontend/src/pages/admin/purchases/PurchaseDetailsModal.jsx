import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Clock } from 'lucide-react'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import { Tabs } from '../../../components/ui/Misc'
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/States'
import { formatDateTime, titleCase } from '../../../lib/utils'
import { PurchaseStatus, Money, Field, Block, statusLabel } from './shared'

const ACTION_LABEL = {
  purchase_initiated: 'Purchase initiated',
  dealer_confirmed: 'Dealer confirmed purchase',
  dealer_declined: 'Dealer declined purchase',
  evidence_submitted: 'Payment evidence submitted',
  evidence_superseded: 'Document superseded',
  verification_started: 'Review started',
  evidence_approved: 'Purchase approved',
  evidence_requested: 'Additional information requested',
  evidence_rejected: 'Submission rejected',
  purchase_cancelled: 'Purchase cancelled',
}

export default function PurchaseDetailsModal({ open, onOpenChange, purchaseId }) {
  const [tab, setTab] = useState('overview')
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-purchase-detail', purchaseId],
    queryFn: () => api.get(`/purchases/${purchaseId}`),
    enabled: Boolean(open && purchaseId),
  })
  useEffect(() => { if (open) setTab('overview') }, [open, purchaseId])

  const purchase = data?.data?.purchase
  const vehicleName = useMemo(() => {
    const v = purchase?.vehicle || purchase?.group?.vehicle || {}
    return [v.manufacturer?.name || v.manufacturer, v.model, v.variant].filter(Boolean).join(' ') || 'Vehicle'
  }, [purchase])

  const tabs = useMemo(() => [
    { value: 'overview', label: 'Overview' },
    { value: 'timeline', label: `Activity (${(purchase?.activity || []).length})` },
  ], [purchase])

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Purchase record" description={purchase ? String(purchase._id) : ''} size="xl" dismissible className="purchases-light-modal">
      {isLoading ? <LoadingState label="Loading purchase record…" /> : isError ? <ErrorState message="Could not load this purchase." onRetry={refetch} /> : !purchase ? <EmptyState title="Purchase not found" /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-line bg-surface px-5 py-4 text-ink">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <PurchaseStatus status={purchase.status} />
                <span className="font-mono text-[10px] text-muted">{String(purchase._id).slice(-8).toUpperCase()}</span>
              </div>
              <h3 className="mt-2 truncate text-lg font-bold text-ink">{purchase.group?.title || 'Purchase'}</h3>
              <p className="mt-0.5 text-xs text-muted">{vehicleName} · {purchase.dealer?.businessName}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-muted">Agreed amount</p>
              <p className="font-mono text-xl font-bold tabular-nums text-ink"><Money value={purchase.totalAmount} currency={purchase.quotationSnapshot?.currency} /></p>
              <p className="mt-0.5 text-[10px] text-muted">Snapshot v{purchase.quotationSnapshot?.revision || 1} · not recalculated</p>
            </div>
          </div>

          <Tabs tabs={tabs} value={tab} onChange={setTab} />

          {tab === 'overview' && (
            <div className="space-y-4">
              <Block title="Purchase overview" note={`Initiated ${formatDateTime(purchase.createdAt)}`}>
                <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3">
                  <Field label="Purchase ID"><span className="font-mono text-xs">{purchase._id}</span></Field>
                  <Field label="Status"><PurchaseStatus status={purchase.status} /></Field>
                  <Field label="Initiated">{formatDateTime(purchase.createdAt)}</Field>
                  <Field label="Last updated">{formatDateTime(purchase.updatedAt)}</Field>
                  <Field label="Buyer">{purchase.buyer?.name || '—'}<span className="block text-[11px] font-normal text-muted">{purchase.buyer?.email || ''}</span></Field>
                  <Field label="Dealer">{purchase.dealer?.businessName || '—'}<span className="block text-[11px] font-normal text-muted">{purchase.dealer?.user?.email || ''}</span></Field>
                  <Field label="Group">{purchase.group?.title || '—'}</Field>
                  <Field label="Group status">{statusLabel(purchase.group?.status)}</Field>
                  <Field label="Cancellation / decline reason">{purchase.cancelReason || purchase.declineReason || '—'}</Field>
                </div>
              </Block>

              <Block title="Quotation & pricing" note="Immutable terms from the selected quotation">
                <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3">
                  <Field label="Quotation reference"><span className="font-mono text-xs">{purchase.offer?._id || String(purchase.offer)}</span></Field>
                  <Field label="Quotation version">v{purchase.quotationSnapshot?.revision || 1}</Field>
                  <Field label="Price type">{titleCase(purchase.quotationSnapshot?.priceType || 'unspecified')}</Field>
                  <Field label="Unit price"><Money value={purchase.quotationSnapshot?.finalPrice ?? purchase.unitPrice} currency={purchase.quotationSnapshot?.currency} /></Field>
                  <Field label="Quantity">{purchase.quantity}</Field>
                  <Field label="Agreed amount"><Money value={purchase.totalAmount} currency={purchase.quotationSnapshot?.currency} /></Field>
                  <Field label="Delivery charges"><Money value={purchase.quotationSnapshot?.deliveryCharges || 0} currency={purchase.quotationSnapshot?.currency} /></Field>
                  <Field label="Taxes declared"><Money value={purchase.quotationSnapshot?.taxes || 0} currency={purchase.quotationSnapshot?.currency} /></Field>
                  <Field label="Quotation total"><Money value={purchase.quotationSnapshot?.totalPayable} currency={purchase.quotationSnapshot?.currency} /></Field>
                  <Field label="Delivery (days)">{purchase.quotationSnapshot?.deliveryDays ?? '—'}</Field>
                  <Field label="Estimated timeframe">{purchase.quotationSnapshot?.estimatedDeliveryTimeframe || '—'}</Field>
                  <Field label="Availability">{titleCase(purchase.quotationSnapshot?.availability || 'unspecified')}</Field>
                </div>
                <p className="mt-4 border-t border-line pt-3 text-[11px] text-muted">Total source: {titleCase(purchase.quotationSnapshot?.totalPayableSource || 'agreed amount')} · the purchase never reads a later quotation revision.</p>
              </Block>
            </div>
          )}

          {tab === 'timeline' && (
            <Block title="Activity timeline" note="Every event comes from a recorded action">
              {!purchase.activity?.length ? <EmptyState icon={Clock} title="No activity recorded" /> : (
                <ol className="space-y-0">
                  {purchase.activity.map((e, i) => (
                    <li key={`${e.action}-${e.at}-${i}`} className="relative grid grid-cols-[110px_16px_1fr] gap-3 pb-4">
                      <span className="pt-0.5 text-[10px] font-medium tabular-nums text-muted">{formatDateTime(e.at)}</span>
                      <span className="relative flex justify-center"><span className="mt-1 h-2.5 w-2.5 rounded-full border-2 border-ink bg-surface" />{i < purchase.activity.length - 1 && <span className="absolute top-3 h-full w-px bg-line" />}</span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ink">{ACTION_LABEL[e.action] || titleCase(e.action)}</p>
                        <p className="mt-0.5 text-[11px] text-muted">{[titleCase(e.actorRole || 'system'), e.note || e.notes].filter(Boolean).join(' · ')}</p>
                        {(e.fromStatus || e.toStatus) && <p className="mt-0.5 text-[10px] text-muted">{e.fromStatus ? statusLabel(e.fromStatus) : '—'} → {e.toStatus ? statusLabel(e.toStatus) : '—'}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Block>
          )}
        </div>
      )}
    </Modal>
  )
}
