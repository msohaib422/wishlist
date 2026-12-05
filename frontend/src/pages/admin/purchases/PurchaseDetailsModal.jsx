import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Download, ExternalLink, FileText, Image as ImageIcon, ShieldCheck, AlertCircle, RotateCcw, Ban, Receipt, Clock } from 'lucide-react'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import { Tabs } from '../../../components/ui/Misc'
import { Badge } from '../../../components/ui/Badge'
import Button from '../../../components/ui/Button'
import { Textarea, Input, Select } from '../../../components/ui/Input'
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/States'
import { formatDate, formatDateTime, titleCase } from '../../../lib/utils'
import { PurchaseStatus, Money, Field, Block, documentLabel, statusLabel } from './shared'
import PurchaseAgreementCard from '../../../components/finance/PurchaseAgreementCard'
import HandoverSection from '../../../components/finance/HandoverSection'

const ACTION_LABEL = {
  purchase_initiated: 'Purchase initiated',
  dealer_confirmed: 'Dealer confirmed purchase',
  dealer_declined: 'Dealer declined purchase',
  evidence_submitted: 'Payment evidence submitted',
  evidence_superseded: 'Document superseded',
  verification_started: 'Administrator started verification',
  evidence_approved: 'Evidence approved',
  evidence_requested: 'Additional evidence requested',
  evidence_rejected: 'Evidence rejected',
  purchase_cancelled: 'Purchase cancelled',
}

async function downloadInvoice(id, name) {
  const res = await api.get(`/purchases/${id}/invoice/pdf`, { responseType: 'blob' })
  const url = URL.createObjectURL(new Blob([res], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${name || 'invoice'}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function ActionBox({ title, description, placeholder, submitLabel, tone = 'primary', onConfirm, busy }) {
  const [value, setValue] = useState('')
  return (
    <div className="rounded-xl border border-line bg-canvas/50 p-4">
      <p className="text-xs font-bold text-ink">{title}</p>
      {description && <p className="mt-0.5 text-[11px] text-muted">{description}</p>}
      <Textarea className="mt-3" rows={2} placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} />
      <div className="mt-2 flex justify-end">
        <Button size="sm" variant={tone} disabled={value.trim().length < 3} loading={busy} onClick={() => onConfirm(value.trim())}>{submitLabel}</Button>
      </div>
    </div>
  )
}

export default function PurchaseDetailsModal({ open, onOpenChange, purchaseId, initialTab = 'overview', onDone }) {
  const queryClient = useQueryClient()
  const [tab, setTab] = useState(initialTab)
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-purchase-detail', purchaseId],
    queryFn: () => api.get(`/purchases/${purchaseId}`),
    enabled: Boolean(open && purchaseId),
  })
  useEffect(() => { if (open) setTab(initialTab) }, [open, purchaseId, initialTab])

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-purchase-detail', purchaseId] })
    queryClient.invalidateQueries({ queryKey: ['admin-purchases'] })
    queryClient.invalidateQueries({ queryKey: ['admin-purchase-overview'] })
    onDone?.()
  }

  const action = (fn, success) => ({
    mutationFn: fn,
    onSuccess: () => { toast.success(success); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Action failed'),
  })
  const startVerification = useMutation(action((note) => api.patch(`/purchases/${purchaseId}/verification`, { status: 'under_verification', note }), 'Verification started'))
  const approve = useMutation(action((note) => api.patch(`/purchases/${purchaseId}/verification`, { status: 'verified', note }), 'Purchase verified — dealer invoice generated'))
  const requestInfo = useMutation(action((reason) => api.post(`/purchases/${purchaseId}/verification/request-info`, { reason }), 'Additional evidence requested'))
  const reject = useMutation(action((reason) => api.post(`/purchases/${purchaseId}/verification/reject`, { reason }), 'Evidence rejected'))
  const cancel = useMutation(action((reason) => api.post(`/purchases/${purchaseId}/cancel`, { reason }), 'Purchase cancelled'))
  const [adjustAmount, setAdjustAmount] = useState('')
  const adjust = useMutation({
    mutationFn: (reason) => api.post(`/admin/purchases/${purchaseId}/invoice/adjustment`, { amount: Number(adjustAmount), reason }),
    onSuccess: () => { toast.success('Credit note appended'); setAdjustAmount(''); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not add credit note'),
  })

  const purchase = data?.data?.purchase
  const canReview = purchase && ['evidence_submitted', 'under_verification', 'confirmed'].includes(purchase.status)
  const canApprove = purchase && ['evidence_submitted', 'under_verification'].includes(purchase.status) && (purchase.evidence || []).some((e) => e.status !== 'superseded')
  const vehicleName = useMemo(() => {
    const v = purchase?.vehicle || purchase?.group?.vehicle || {}
    return [v.manufacturer?.name || v.manufacturer, v.model, v.variant].filter(Boolean).join(' ') || 'Vehicle'
  }, [purchase])

  const [disputeDecision, setDisputeDecision] = useState('reopen_handover')
  const [disputeReason, setDisputeReason] = useState('')
  const resolveDispute = useMutation({
    mutationFn: (disputeId) => api.post(`/admin/disputes/${disputeId}/resolve`, { decision: disputeDecision, reason: disputeReason }),
    onSuccess: () => { toast.success('Delivery dispute resolved'); setDisputeReason(''); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not resolve dispute'),
  })

  const tabs = useMemo(() => [
    { value: 'overview', label: 'Overview' },
    { value: 'handover', label: `Agreement & Handover${purchase?.disputes?.some((d) => ['open', 'under_review', 'reopened'].includes(d.status)) ? ' (!)' : ''}` },
    { value: 'evidence', label: `Evidence (${(purchase?.evidence || []).length})` },
    { value: 'verification', label: 'Verification' },
    { value: 'invoice', label: 'Dealer invoice' },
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
                  <Field label="Purchase Ref ID"><span className="font-mono text-xs font-bold">{purchase.purchaseReferenceId || String(purchase._id).slice(-8).toUpperCase()}</span></Field>
                  <Field label="Status"><PurchaseStatus status={purchase.status} /></Field>
                  <Field label="Initiated">{formatDateTime(purchase.createdAt)}</Field>
                  <Field label="Buyer">{purchase.buyer?.name || '—'}<span className="block text-[11px] font-normal text-muted">{purchase.buyer?.email || ''}{purchase.buyer?.phone ? ` · ${purchase.buyer.phone}` : ''}{purchase.buyer?.cnicNumber ? ` · CNIC ${purchase.buyer.cnicNumber}` : ''}</span></Field>
                  <Field label="Dealer">{purchase.dealer?.businessName || '—'}<span className="block text-[11px] font-normal text-muted">{purchase.dealer?.user?.name ? `${purchase.dealer.user.name} · ` : ''}{purchase.dealer?.phone || purchase.dealer?.user?.email || ''}</span></Field>
                  <Field label="Vehicle">{vehicleName}<span className="block text-[11px] font-normal text-muted">{[purchase.vehicle?.year, purchase.vehicleDetails?.color, purchase.vehicle?.engine, purchase.vehicle?.transmission].filter(Boolean).join(' · ') || '—'}</span></Field>
                  <Field label="Group">{purchase.group?.title || '—'}</Field>
                  <Field label="Advance Payment">{purchase.advanceInvoice ? `${purchase.advanceInvoice.paymentStatus.replace(/_/g, ' ')} (${purchase.advanceInvoice.invoiceNumber})` : 'Not issued'}</Field>
                  <Field label="Delivery Status">{titleCase((purchase.delivery?.status || 'not_started').replace(/_/g, ' '))}</Field>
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

          {tab === 'handover' && (
            <div className="space-y-4">
              <PurchaseAgreementCard purchase={purchase} canRevise={true} onChanged={refresh} />
              <HandoverSection purchase={purchase} role="admin" onChanged={refresh} />
              {(purchase.disputes || []).filter((d) => ['open', 'under_review', 'reopened'].includes(d.status)).map((d) => (
                <Block key={d._id} title={`Admin Dispute Resolution · ${d.disputeReferenceId}`} note={d.status.replace(/_/g, ' ')}>
                  <div className="space-y-3 text-xs">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-line bg-canvas/50 p-3">
                        <p className="text-[10px] font-bold uppercase text-muted">Buyer Statement</p>
                        <p className="mt-1 text-ink">{d.buyerStatement}</p>
                      </div>
                      <div className="rounded-lg border border-line bg-canvas/50 p-3">
                        <p className="text-[10px] font-bold uppercase text-muted">Dealer Handover Record</p>
                        <p className="mt-1 text-ink">{d.dealerStatement || 'No notes provided'}</p>
                        {d.dealerDeliverySnapshot?.actualDeliveryDate && (
                          <p className="mt-1 text-[11px] text-muted">Marked delivered: {d.dealerDeliverySnapshot.actualDeliveryDate} {d.dealerDeliverySnapshot.actualDeliveryTime}</p>
                        )}
                      </div>
                    </div>
                    <Select label="Resolution Decision" value={disputeDecision} onChange={(e) => setDisputeDecision(e.target.value)}>
                      <option value="reopen_handover">Reopen Handover (Awaiting Collection)</option>
                      <option value="uphold_buyer">Uphold Buyer Claim (Reset Delivery)</option>
                      <option value="uphold_dealer">Uphold Dealer Confirmation (Mark Completed)</option>
                      <option value="cancel_purchase">Cancel Purchase</option>
                    </Select>
                    <Textarea label="Admin Investigation Reason" rows={3} value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)} placeholder="Record findings and reason for this decision..." />
                    <div className="flex justify-end">
                      <Button size="sm" variant="accent" disabled={disputeReason.trim().length < 5} loading={resolveDispute.isPending} onClick={() => resolveDispute.mutate(d._id)}>
                        Record Resolution
                      </Button>
                    </div>
                  </div>
                </Block>
              ))}
            </div>
          )}

          {tab === 'evidence' && (
            <div className="space-y-3">
              <Block title="Submitted documents" note={`${(purchase.evidence || []).length} record(s) · history is never deleted`}>
                {!purchase.evidence?.length ? <EmptyState title="No evidence submitted" description="The buyer or dealer has not uploaded transaction documents yet." /> : (
                  <ul className="space-y-2">
                    {purchase.evidence.map((e) => (
                      <li key={e._id || e.publicId} className="rounded-xl border border-line bg-surface p-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-3">
                            {e.resourceType === 'image' ? <ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" /> : <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" />}
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-ink">{e.originalName || 'Evidence document'}</p>
                              <p className="mt-0.5 text-[11px] text-muted">{documentLabel(e.documentType)} · {formatDateTime(e.uploadedAt)}{e.description ? ` · ${e.description}` : ''}{e.note ? ` · ${e.note}` : ''}</p>
                              {e.status === 'superseded' && <Badge tone="muted" className="mt-1">Superseded — retained for record</Badge>}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-semibold text-ink transition hover:bg-canvas"><ExternalLink className="h-3 w-3" /> Preview</a>
                            <a href={e.url} download={e.originalName || 'evidence'} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-semibold text-ink transition hover:bg-canvas"><Download className="h-3 w-3" /> Save</a>
                          </div>
                        </div>
                        {e.resourceType === 'image' && e.status !== 'superseded' && (
                          <img src={e.url} alt={e.originalName || 'Evidence'} className="mt-3 max-h-56 w-full rounded-lg border border-line bg-canvas/60 object-contain" />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Block>
              {canReview && purchase.status !== 'under_verification' && (
                <ActionBox title="Begin verification" description="Records a reviewer and moves the purchase under verification." placeholder="Internal note (optional)" submitLabel="Start verification" onConfirm={(note) => startVerification.mutate(note)} busy={startVerification.isPending} />
              )}
            </div>
          )}

          {tab === 'verification' && (
            <div className="space-y-3">
              <Block title="Verification record" note={purchase.verification?.decision || 'pending'}>
                <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3">
                  <Field label="Decision">{titleCase(purchase.verification?.decision || 'pending')}</Field>
                  <Field label="Reviewer">{purchase.verifiedBy?.name || (purchase.verification?.reviewer ? 'Assigned' : '—')}</Field>
                  <Field label="Started">{formatDateTime(purchase.verification?.startedAt)}</Field>
                  <Field label="Decided">{formatDateTime(purchase.verification?.decidedAt || purchase.verifiedAt)}</Field>
                  <Field label="Resubmissions">{purchase.verification?.resubmissionCount || 0}</Field>
                  <Field label="Review notes">{purchase.verification?.notes || '—'}</Field>
                  <Field label="Last request reason" className="col-span-full">{purchase.verification?.requestReason || '—'}</Field>
                </div>
              </Block>

              {canReview && (
                <div className="grid gap-3 md:grid-cols-2">
                  <ActionBox title="Approve evidence" description="Generates the dealer invoice. Requires at least one active document." placeholder="Approval note (optional)" submitLabel="Approve & generate invoice" tone="primary" onConfirm={(note) => approve.mutate(note)} busy={approve.isPending} />
                  <ActionBox title="Request additional evidence" description="Returns the purchase to the buyer for resubmission. Existing evidence is retained." placeholder="What is missing or unreadable?" submitLabel="Request evidence" tone="outline" onConfirm={(reason) => requestInfo.mutate(reason)} busy={requestInfo.isPending} />
                  <ActionBox title="Reject evidence" description="Cancels the purchase with a mandatory reason. All records are preserved." placeholder="Reason for rejection" submitLabel="Reject evidence" tone="danger" onConfirm={(reason) => reject.mutate(reason)} busy={reject.isPending} />
                  {!['verified', 'cancelled'].includes(purchase.status) && (
                    <ActionBox title="Cancel purchase" description="Administrator cancellation with a recorded reason." placeholder="Cancellation reason" submitLabel="Cancel purchase" tone="outline" onConfirm={(reason) => cancel.mutate(reason)} busy={cancel.isPending} />
                  )}
                </div>
              )}
              {purchase.status === 'verified' && (
                <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800"><ShieldCheck className="h-4 w-4" /> Evidence approved on {formatDateTime(purchase.verifiedAt)}. The dealer invoice is now part of the permanent financial record.</p>
              )}
            </div>
          )}

          {tab === 'invoice' && (
            <div className="space-y-3">
              {!purchase.invoice ? (
                <EmptyState icon={Receipt} title="No dealer invoice yet" description="An invoice is generated automatically and exactly once when the purchase is verified." />
              ) : (
                <>
                  <Block title="Dealer sale invoice" note={purchase.invoice.invoiceNumber}>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3">
                      <Field label="Invoice number"><span className="font-mono text-xs">{purchase.invoice.invoiceNumber}</span></Field>
                      <Field label="Payment status">{titleCase(purchase.invoice.paymentStatus || 'pending')}</Field>
                      <Field label="Generated">{formatDateTime(purchase.invoice.generatedAt)}</Field>
                      <Field label="Verified on">{formatDate(purchase.invoice.verifiedAt)}</Field>
                      <Field label="Unit price"><Money value={purchase.invoice.unitPrice} currency={purchase.invoice.currency} /></Field>
                      <Field label="Total payable"><Money value={purchase.invoice.totalPayable} currency={purchase.invoice.currency} /></Field>
                      <Field label="Delivery charges"><Money value={purchase.invoice.deliveryCharges} currency={purchase.invoice.currency} /></Field>
                      <Field label="Taxes"><Money value={purchase.invoice.taxes} currency={purchase.invoice.currency} /></Field>
                      <Field label="Authorized reference"><span className="font-mono text-[11px]">{purchase.invoice.verifiedBy}</span></Field>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => downloadInvoice(purchaseId, purchase.invoice.invoiceNumber)}><Download className="h-3.5 w-3.5" /> Download PDF</Button>
                    </div>
                    <p className="mt-3 border-t border-line pt-3 text-[11px] text-muted">Issued invoices are immutable. Corrections are appended as credit notes; no issued amount is silently changed.</p>
                  </Block>
                  <Block title="Credit notes" note={`${(purchase.invoice.adjustments || []).length} adjustment(s)`}>
                    {(purchase.invoice.adjustments || []).length === 0 ? <p className="text-xs text-muted">No adjustments issued.</p> : (
                      <ul className="space-y-2">
                        {purchase.invoice.adjustments.map((a) => (
                          <li key={a.reference} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-canvas/40 px-3 py-2 text-xs">
                            <div><p className="font-mono font-bold text-ink">{a.reference}</p><p className="text-[11px] text-muted">{a.reason} · {formatDateTime(a.createdAt)}</p></div>
                            <Money value={a.amount} currency={purchase.invoice.currency} className="font-bold text-ink" />
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-[140px_1fr_auto]">
                      <Input label="Amount" type="number" min="1" value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} />
                      <Input label="Reason" placeholder="Reason for credit note" id="adjust-reason" />
                      <div className="flex items-end">
                        <Button size="sm" variant="outline" loading={adjust.isPending} disabled={Number(adjustAmount) <= 0} onClick={() => {
                          const el = document.getElementById('adjust-reason')
                          if (!el?.value.trim()) { toast.error('A reason is required'); return }
                          adjust.mutate(el.value.trim())
                        }}>Add credit note</Button>
                      </div>
                    </div>
                  </Block>
                </>
              )}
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
                        <p className="mt-0.5 text-[11px] text-muted">{[titleCase(e.actorRole || 'system'), e.source === 'verification' ? 'verification review' : null, e.note || e.notes].filter(Boolean).join(' · ')}</p>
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
