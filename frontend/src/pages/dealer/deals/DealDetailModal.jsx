import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  Check, XCircle, Upload, Download, ExternalLink, FileText, UsersRound,
  Truck, ShieldCheck, Clock, MapPin, CircleDollarSign, History, MessageSquare,
  ArrowUpRight, CarFront, AlertCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import { Badge, StatusBadge } from '../../../components/ui/Badge'
import { Tabs, Progress } from '../../../components/ui/Misc'
import { Input, Select, Textarea } from '../../../components/ui/Input'
import Button from '../../../components/ui/Button'
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/States'
import { formatINR, formatPKR, formatDate, formatDateTime, timeLeft, titleCase, initials, getErrorMessage, cn } from '../../../lib/utils'
import { PurchaseStatus, Money, Block, Field, documentLabel } from '../../admin/purchases/shared'

const DOC_TYPES = ['sales_receipt', 'payment_receipt', 'bank_transfer', 'delivery_document', 'signed_agreement', 'other']

function PurchaseRow({ purchase, groupId, onUpdated }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [showDecline, setShowDecline] = useState(false)
  const [declineReason, setDeclineReason] = useState('')
  const [showUpload, setShowUpload] = useState(false)
  const [showEvidenceList, setShowEvidenceList] = useState(false)
  const [docType, setDocType] = useState('sales_receipt')
  const [description, setDescription] = useState('')
  const [files, setFiles] = useState([])
  const [downloading, setDownloading] = useState(false)

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['offers', 'deal', groupId] })
    queryClient.invalidateQueries({ queryKey: ['offers', 'deals'] })
    queryClient.invalidateQueries({ queryKey: ['purchases'] })
    queryClient.invalidateQueries({ queryKey: ['dealer', 'analytics'] })
    onUpdated?.()
  }

  const confirm = useMutation({
    mutationFn: () => api.patch(`/purchases/${purchase._id}/confirm`, {}),
    onSuccess: () => {
      toast.success(`Purchase confirmed for ${purchase.buyer?.name || 'buyer'}`)
      invalidateAll()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const decline = useMutation({
    mutationFn: () => api.post(`/purchases/${purchase._id}/decline`, { reason: declineReason.trim() }),
    onSuccess: () => {
      toast.success('Purchase declined')
      setShowDecline(false)
      setDeclineReason('')
      invalidateAll()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const uploadEvidence = useMutation({
    mutationFn: () => {
      const form = new FormData()
      files.forEach((f) => form.append('files', f))
      form.append('documentType', docType)
      if (description.trim()) form.append('description', description.trim())
      return api.post(`/purchases/${purchase._id}/evidence/batch`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    },
    onSuccess: () => {
      toast.success('Transaction evidence uploaded')
      setFiles([])
      setDescription('')
      setShowUpload(false)
      setShowEvidenceList(true)
      invalidateAll()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const downloadInvoice = async () => {
    try {
      setDownloading(true)
      const blob = await api.get(`/purchases/${purchase._id}/invoice/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `${purchase.invoice?.invoiceNumber || 'invoice'}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(getErrorMessage(e) || 'Could not download invoice')
    } finally {
      setDownloading(false)
    }
  }

  const activeEvidence = (purchase.evidence || []).filter((e) => e.status !== 'superseded')
  const canConfirm = purchase.status === 'pending_dealer_confirmation'
  const canUpload = ['confirmed', 'evidence_submitted'].includes(purchase.status)

  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink text-xs font-bold text-white">
            {initials(purchase.buyer?.name || 'B')}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-bold text-ink">{purchase.buyer?.name || 'Buyer'}</p>
              <PurchaseStatus status={purchase.status} />
            </div>
            <p className="mt-0.5 truncate text-xs text-muted">
              {purchase.buyer?.email || '—'}
              {purchase.buyer?.phone ? ` · ${purchase.buyer.phone}` : ''}
              {purchase.buyer?.city ? ` · ${purchase.buyer.city}` : ''}
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="font-mono text-sm font-extrabold text-ink">
            <Money value={purchase.totalAmount} currency={purchase.agreedTerms?.currency} />
          </p>
          <p className="text-[11px] text-muted">
            Qty {purchase.quantity || 1} · {formatDate(purchase.createdAt)}
          </p>
        </div>
      </div>

      {/* Quick metadata + actions */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
          <span className="font-mono text-[10px]">#{String(purchase._id).slice(-8).toUpperCase()}</span>
          <span>·</span>
          <button
            type="button"
            onClick={() => setShowEvidenceList((v) => !v)}
            className="inline-flex items-center gap-1 font-medium text-ink-soft hover:text-ink"
          >
            <FileText className="h-3.5 w-3.5" />
            {activeEvidence.length} evidence doc{activeEvidence.length === 1 ? '' : 's'}
          </button>
          {purchase.invoice && (
            <>
              <span>·</span>
              <span className="font-semibold text-emerald-700">{purchase.invoice.invoiceNumber}</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canConfirm && (
            <>
              <Button size="sm" variant="accent" loading={confirm.isPending} onClick={() => confirm.mutate()}>
                <Check className="h-3.5 w-3.5" /> Confirm order
              </Button>
              <Button size="sm" variant="outline" className="text-danger" onClick={() => setShowDecline((v) => !v)}>
                <XCircle className="h-3.5 w-3.5" /> Decline
              </Button>
            </>
          )}
          {canUpload && (
            <Button size="sm" variant={showUpload ? 'soft' : 'outline'} onClick={() => setShowUpload((v) => !v)}>
              <Upload className="h-3.5 w-3.5" /> {showUpload ? 'Hide upload' : 'Upload proof'}
            </Button>
          )}
          {purchase.invoice && (
            <Button size="sm" variant="outline" loading={downloading} onClick={downloadInvoice}>
              <Download className="h-3.5 w-3.5" /> Invoice PDF
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => navigate(`/purchases/${purchase._id}`)}>
            Open <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Decline panel */}
      {showDecline && canConfirm && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-danger/20 bg-danger/5 p-3">
          <Textarea
            label="Reason for declining"
            rows={2}
            value={declineReason}
            onChange={(e) => setDeclineReason(e.target.value)}
            placeholder="Explain why this purchase request cannot be fulfilled (min 3 characters)…"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setShowDecline(false)}>Cancel</Button>
            <Button
              size="sm"
              variant="danger"
              disabled={declineReason.trim().length < 3}
              loading={decline.isPending}
              onClick={() => decline.mutate()}
            >
              Confirm decline
            </Button>
          </div>
        </div>
      )}

      {/* Upload evidence panel */}
      {showUpload && canUpload && (
        <div className="mt-3 space-y-3 rounded-xl border border-line bg-canvas/60 p-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Document type" value={docType} onChange={(e) => setDocType(e.target.value)}>
              {DOC_TYPES.map((t) => (
                <option key={t} value={t}>{documentLabel(t)}</option>
              ))}
            </Select>
            <Input
              label="Description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Booking slip & bank receipt"
            />
          </div>
          <input
            type="file"
            multiple
            accept="image/*,.pdf"
            onChange={(e) => setFiles([...(e.target.files || [])])}
            className="block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted">{files.length ? `${files.length} file(s) selected` : 'JPEG, PNG or PDF'}</span>
            <Button size="sm" variant="accent" disabled={!files.length} loading={uploadEvidence.isPending} onClick={() => uploadEvidence.mutate()}>
              <Upload className="h-3.5 w-3.5" /> Submit evidence
            </Button>
          </div>
        </div>
      )}

      {/* Evidence list */}
      {showEvidenceList && (
        <div className="mt-3 space-y-2 border-t border-line pt-3">
          {purchase.evidence?.length ? (
            purchase.evidence.map((e) => (
              <div key={e._id} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-canvas/40 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ink">{e.originalName || 'Document'}</p>
                  <p className="text-[10px] text-muted">
                    {documentLabel(e.documentType)} · {formatDateTime(e.uploadedAt)}
                    {e.status === 'superseded' ? ' · superseded' : ''}
                  </p>
                </div>
                <a href={e.url} target="_blank" rel="noreferrer" className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink" title="Open file">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            ))
          ) : (
            <p className="text-xs text-muted">No transaction documents uploaded yet.</p>
          )}
        </div>
      )}

      {(purchase.cancelReason || purchase.declineReason) && (
        <p className="mt-3 rounded-lg bg-danger/5 px-3 py-2 text-xs text-danger">
          Reason: {purchase.cancelReason || purchase.declineReason}
        </p>
      )}
    </div>
  )
}

export default function DealDetailModal({ open, onOpenChange, groupId }) {
  const navigate = useNavigate()
  const [tab, setTab] = useState('purchases')

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['offers', 'deal', groupId],
    queryFn: () => api.get(`/offers/deals/${groupId}`),
    enabled: Boolean(open && groupId),
  })

  const deal = data?.data?.deal
  const group = deal?.group
  const offer = deal?.selectedOffer
  const purchases = deal?.purchases || []
  const notInitiated = deal?.notInitiatedMembers || []
  const revisions = deal?.revisions || []
  const messages = deal?.messages || []
  const stats = deal?.purchaseStats || {}

  const vehicleName = group?.vehicle
    ? [group.vehicle.manufacturer?.name, group.vehicle.model, group.vehicle.variant].filter(Boolean).join(' ')
    : 'Vehicle'

  const exShowroom = Number(group?.vehicle?.exShowroomPrice || 0)
  const savingsPerUnit = exShowroom > 0 && offer?.finalPrice ? Math.max(0, exShowroom - offer.finalPrice) : 0

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={group?.title || 'Deal workspace'}
      size="xl"
      dismissible
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button variant="outline" size="sm" onClick={() => { onOpenChange(false); navigate(`/groups/${groupId}`) }}>
            Open group page <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Close</Button>
        </div>
      )}
    >
      {isLoading ? (
        <LoadingState label="Loading deal workspace…" />
      ) : isError || !deal ? (
        <ErrorState message="Could not load deal details." onRetry={refetch} />
      ) : (
        <div className="space-y-5">
          {/* Deal header summary */}
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-line bg-canvas/50 p-4">
            <div className="flex min-w-0 items-start gap-3.5">
              {group.vehicle?.images?.[0]?.url ? (
                <img src={group.vehicle.images[0].url} alt={vehicleName} className="h-16 w-24 shrink-0 rounded-xl object-cover" />
              ) : (
                <span className="grid h-16 w-20 shrink-0 place-items-center rounded-xl bg-ink/5 text-muted">
                  <CarFront className="h-6 w-6" />
                </span>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={group.status} />
                  {stats.needsDealerAction > 0 && (
                    <Badge tone="warning">{stats.needsDealerAction} action{stats.needsDealerAction === 1 ? '' : 's'} needed</Badge>
                  )}
                  <Badge tone="ink">{group.memberCount} buyer{group.memberCount === 1 ? '' : 's'}</Badge>
                </div>
                <p className="mt-1.5 text-sm font-bold text-ink">{vehicleName}</p>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted">
                  {(group.city || group.state) && (
                    <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {[group.city, group.state].filter(Boolean).join(', ')}</span>
                  )}
                  <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Window: {timeLeft(group.purchaseDeadline)}</span>
                </div>
              </div>
            </div>

            <div className="text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Winning price / unit</p>
              <p className="text-xl font-extrabold text-ink">{formatINR(offer?.finalPrice || 0, true)}</p>
              {savingsPerUnit > 0 && (
                <p className="text-[11px] font-semibold text-success">Saves {formatINR(savingsPerUnit, true)} vs ex-showroom</p>
              )}
            </div>
          </div>

          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'purchases', label: 'Buyer purchases', count: purchases.length },
              { value: 'quotation', label: 'Winning quotation', count: revisions.length },
              { value: 'activity', label: 'Group & activity', count: messages.length },
            ]}
          />

          {tab === 'purchases' && (
            <div className="space-y-5">
              {/* Fulfillment KPIs */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  { label: 'Active buyers', value: group.memberCount, tone: 'text-ink' },
                  { label: 'Awaiting confirm', value: stats.pendingConfirmation || 0, tone: stats.pendingConfirmation > 0 ? 'text-warning' : 'text-ink' },
                  { label: 'In progress', value: (stats.awaitingEvidence || 0) + (stats.underReview || 0), tone: 'text-info' },
                  { label: 'Verified', value: stats.verified || 0, tone: 'text-success' },
                  { label: 'Not initiated', value: stats.notInitiated || 0, tone: 'text-muted' },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl border border-line bg-canvas/40 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{m.label}</p>
                    <p className={cn('mt-1 text-lg font-extrabold', m.tone)}>{m.value}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-line bg-surface p-4">
                <Progress
                  value={stats.fulfillmentPercent || 0}
                  tone="success"
                  label={`Verified fulfillment (${stats.verified || 0}/${group.memberCount || 0} buyers verified · ${formatINR(stats.verifiedValue || 0, true)} of ${formatINR(stats.potentialValue || 0, true)})`}
                />
              </div>

              {/* Purchase list */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted">Buyer purchase orders ({purchases.length})</h4>
                  <button type="button" onClick={() => { onOpenChange(false); navigate('/dealer/purchases') }} className="text-xs font-semibold text-accent-dark hover:underline">
                    All dealer purchases →
                  </button>
                </div>

                {purchases.length ? (
                  <div className="space-y-3">
                    {purchases.map((p) => (
                      <PurchaseRow key={p._id} purchase={p} groupId={group._id} />
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={AlertCircle}
                    title="No buyer purchases initiated yet"
                    description={`Buyers in this group have until ${formatDate(group.purchaseDeadline)} to initiate their individual purchases.`}
                  />
                )}
              </div>

              {/* Members who haven't initiated */}
              {notInitiated.length > 0 && (
                <Block title="Group members yet to initiate" note={`${notInitiated.length} remaining`}>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {notInitiated.map((m) => (
                      <div key={m._id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas/40 px-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-ink/5 text-[11px] font-bold text-ink">
                            {initials(m.user?.name || 'M')}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-ink">
                              {m.user?.name || 'Member'} {m.role === 'creator' && <span className="text-accent-dark">(Creator)</span>}
                            </p>
                            <p className="text-[11px] text-muted">{[m.user?.city, m.user?.state].filter(Boolean).join(', ') || 'Location —'}</p>
                          </div>
                        </div>
                        <Badge tone={m.purchaseStatus === 'cancelled' ? 'danger' : 'muted'}>
                          {m.purchaseStatus === 'cancelled' ? 'Cancelled' : 'Pending'}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </Block>
              )}
            </div>
          )}

          {tab === 'quotation' && (
            <div className="space-y-5">
              <Block title="Commercial quotation terms" note={`Version ${(offer?.revisionCount || 0) + 1}`}>
                <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                  <Field label="Price per unit">{formatPKR(offer?.pricePerUnit)}</Field>
                  <Field label="Group discount">{formatPKR(offer?.discount || 0)}</Field>
                  <Field label="Final group price"><span className="font-bold text-accent-dark">{formatPKR(offer?.finalPrice)}</span></Field>
                  <Field label="On-road price">{offer?.onRoadPrice ? formatPKR(offer.onRoadPrice) : '—'}</Field>
                  <Field label="Delivery lead time">{offer?.deliveryDays} days{offer?.estimatedDeliveryTimeframe ? ` (${offer.estimatedDeliveryTimeframe})` : ''}</Field>
                  <Field label="Availability">{titleCase(offer?.availability || 'unspecified')}</Field>
                  <Field label="Warranty">{offer?.warranty || offer?.manufacturerWarranty || '—'}</Field>
                  <Field label="Free services">{offer?.freeServices || offer?.servicePackage || '—'}</Field>
                  <Field label="Validity">{offer?.validityDays || 7} days · Selected {formatDate(offer?.selectedAt || group.selectedAt)}</Field>
                </div>

                {offer?.extras?.length > 0 && (
                  <div className="mt-4 border-t border-line pt-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Included extras</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {offer.extras.map((e) => (
                        <span key={e} className="rounded-md bg-canvas px-2.5 py-1 text-xs font-medium text-ink-soft">{e}</span>
                      ))}
                    </div>
                  </div>
                )}

                {offer?.paymentTerms && (
                  <div className="mt-4 border-t border-line pt-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Payment terms</p>
                    <p className="mt-1 whitespace-pre-wrap text-xs text-ink-soft">{offer.paymentTerms}</p>
                  </div>
                )}

                {offer?.message && (
                  <div className="mt-4 border-t border-line pt-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Message to group</p>
                    <p className="mt-1 text-xs italic text-ink-soft">“{offer.message}”</p>
                  </div>
                )}

                {offer?.termsAndConditions && (
                  <div className="mt-4 border-t border-line pt-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Terms & conditions</p>
                    <p className="mt-1 whitespace-pre-wrap text-xs text-ink-soft">{offer.termsAndConditions}</p>
                  </div>
                )}
              </Block>

              <Block title="Quotation revision history" note={`${revisions.length} version(s)`}>
                {revisions.length ? (
                  <div className="space-y-2.5">
                    {revisions.map((r) => (
                      <div key={r._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas/40 px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink/5 text-xs font-bold text-ink">
                            v{r.revisionNumber}
                          </span>
                          <div>
                            <p className="text-xs font-bold text-ink">
                              {formatPKR(r.snapshot?.finalPrice)} · {r.snapshot?.deliveryDays ?? '—'} days delivery
                            </p>
                            <p className="text-[11px] text-muted">
                              {r.changeReason || (r.isInitial ? 'Initial quotation' : 'Updated quotation')}
                              {r.submittedBy?.name ? ` · by ${r.submittedBy.name}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] text-muted">{formatDateTime(r.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted">No revision snapshots recorded.</p>
                )}
              </Block>
            </div>
          )}

          {tab === 'activity' && (
            <div className="space-y-5">
              <Block title="Group & vehicle overview">
                <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                  <Field label="Group creator">{group.createdBy?.name || '—'}</Field>
                  <Field label="Target size">{group.targetSize} members</Field>
                  <Field label="Active members">{group.memberCount} members</Field>
                  <Field label="Selected on">{formatDateTime(group.selectedAt)}</Field>
                  <Field label="Purchase deadline">{formatDateTime(group.purchaseDeadline)}</Field>
                  <Field label="Vehicle ex-showroom">{exShowroom ? formatPKR(exShowroom) : '—'}</Field>
                </div>
                {group.description && (
                  <div className="mt-4 border-t border-line pt-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Group description</p>
                    <p className="mt-1 text-xs text-ink-soft">{group.description}</p>
                  </div>
                )}
              </Block>

              <Block title="Group activity feed" note={`${messages.length} item(s)`}>
                {messages.length ? (
                  <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                    {messages.map((m) => (
                      <div
                        key={m._id}
                        className={cn(
                          'rounded-xl px-3.5 py-2.5 text-xs',
                          m.type === 'system'
                            ? 'bg-canvas text-muted'
                            : m.type === 'announcement'
                              ? 'border border-accent/30 bg-accent/5 text-ink'
                              : 'border border-line bg-surface text-ink-soft'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-ink">{m.authorName || 'System'}</span>
                          <span className="text-[10px] text-muted">{formatDateTime(m.createdAt)}</span>
                        </div>
                        <p className="mt-1">{m.text}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted">No messages or system events recorded yet.</p>
                )}
              </Block>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
