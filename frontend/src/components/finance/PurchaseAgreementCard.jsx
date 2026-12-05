import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FileCheck2, Download, QrCode, RefreshCw, History, ExternalLink, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { Card, CardHeader, CardBody } from '../ui/Card'
import { Badge } from '../ui/Badge'
import Button from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Textarea } from '../ui/Input'
import { cn, formatDate, formatDateTime, formatPKR, getErrorMessage } from '../../lib/utils'

const AGREEMENT_TONE = {
  active: 'success',
  revised: 'warning',
  superseded: 'warning',
  cancelled: 'danger',
}

function DetailRow({ label, value, mono = false, strong = false, tone = '' }) {
  return (
    <div className="flex flex-col gap-1 border-b border-line/60 py-2 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-muted">{label}</span>
      <span className={cn('min-w-0 break-words text-left sm:text-right', mono && 'font-mono', strong ? 'text-sm font-extrabold' : 'text-xs', tone || 'text-ink')}>
        {value ?? '—'}
      </span>
    </div>
  )
}

export default function PurchaseAgreementCard({ purchase, canRevise = false, onChanged }) {
  const queryClient = useQueryClient()
  const [viewOpen, setViewOpen] = useState(false)
  const [reviseOpen, setReviseOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [downloading, setDownloading] = useState(false)

  const agreements = purchase?.agreements || []
  const active = agreements.find((a) => a.status === 'active') || agreements[0] || purchase?.activeAgreement
  const purchaseId = purchase?._id

  const revise = useMutation({
    mutationFn: () => api.post(`/purchases/${purchaseId}/agreements/revise`, { reason }),
    onSuccess: () => {
      toast.success('New agreement revision generated')
      setReason('')
      setReviseOpen(false)
      queryClient.invalidateQueries({ queryKey: ['purchase', purchaseId] })
      queryClient.invalidateQueries({ queryKey: ['dealer-purchase', purchaseId] })
      queryClient.invalidateQueries({ queryKey: ['admin-purchase-detail', purchaseId] })
      onChanged?.()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const downloadPdf = async (version) => {
    try {
      setDownloading(true)
      const qs = version ? `?version=${version}` : ''
      const blob = await api.get(`/purchases/${purchaseId}/agreements/pdf${qs}`, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `${active?.documentId || 'purchase-agreement'}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(getErrorMessage(e))
    } finally {
      setDownloading(false)
    }
  }

  if (!active) {
    return (
      <Card>
        <CardHeader
          title="Vehicle Purchase & Handover Agreement"
          subtitle="Automatically generated once the advance payment is verified"
        />
        <CardBody>
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-line bg-canvas/50 p-4">
            <FileCheck2 className="h-5 w-5 text-muted" />
            <div className="text-xs text-muted">
              <p className="font-semibold text-ink">Not yet generated</p>
              <p className="mt-0.5">
                The official Purchase &amp; Handover Agreement with QR verification will be issued automatically after advance payment verification.
              </p>
            </div>
          </div>
        </CardBody>
      </Card>
    )
  }

  const fin = active.snapshots?.financial || {}
  const col = active.snapshots?.collection || {}
  const verifyPath = `/verify/agreement/${active.qrToken}`

  return (
    <>
      <Card>
        <CardHeader
          title="Vehicle Purchase & Handover Agreement"
          subtitle={`${active.documentId} · Version ${active.version}`}
          action={<Badge tone={AGREEMENT_TONE[active.status] || 'neutral'}>{active.status}</Badge>}
        />
        <CardBody className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-canvas/50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Document ID</p>
              <p className="mt-1 font-mono text-xs font-bold text-ink">{active.documentId}</p>
            </div>
            <div className="rounded-xl border border-line bg-canvas/50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Generated</p>
              <p className="mt-1 text-xs font-semibold text-ink">{formatDateTime(active.generatedAt)}</p>
            </div>
            <div className="rounded-xl border border-line bg-canvas/50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Remaining at handover</p>
              <p className="mt-1 font-mono text-xs font-bold text-ink">{formatPKR(fin.remainingBalance ?? 0)}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="accent" loading={downloading} onClick={() => downloadPdf()}>
              <Download className="h-3.5 w-3.5" /> Download Agreement PDF
            </Button>
            <Button size="sm" variant="outline" onClick={() => setViewOpen(true)}>
              <FileCheck2 className="h-3.5 w-3.5" /> View Details
            </Button>
            <a
              href={verifyPath}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-canvas"
            >
              <QrCode className="h-3.5 w-3.5 text-accent-dark" /> QR Verification <ExternalLink className="h-3 w-3 text-muted" />
            </a>
            {canRevise && purchase?.status !== 'cancelled' && (
              <Button size="sm" variant="outline" onClick={() => setReviseOpen(true)}>
                <RefreshCw className="h-3.5 w-3.5" /> Issue Revision
              </Button>
            )}
          </div>

          {agreements.length > 1 && (
            <div className="border-t border-line pt-3">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                <History className="h-3.5 w-3.5" /> Version History ({agreements.length})
              </p>
              <div className="mt-2 space-y-1.5">
                {agreements.map((a) => (
                  <div key={a._id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-ink">{a.documentId}</span>
                      <span className="ml-2 text-muted">v{a.version} · {formatDate(a.generatedAt)}</span>
                      {a.actionReason && <span className="ml-2 text-[11px] text-muted">({a.actionReason})</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={AGREEMENT_TONE[a.status] || 'neutral'}>{a.status}</Badge>
                      <button
                        type="button"
                        onClick={() => downloadPdf(a.version)}
                        className="rounded-md border border-line px-2 py-1 text-[11px] font-semibold text-ink hover:bg-canvas"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Modal open={viewOpen} onOpenChange={setViewOpen} title="WISHLIST – Vehicle Purchase & Handover Agreement" description={`${active.documentId} · Version ${active.version}`} size="lg" dismissible>
        <div className="space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas/60 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-success" />
              <span className="break-words font-semibold text-ink">Official Transaction &amp; Handover Reference</span>
            </div>
            <Badge tone={AGREEMENT_TONE[active.status] || 'neutral'}>{active.status}</Badge>
          </div>

          <section className="rounded-xl border border-line p-4 sm:p-5">
            <h4 className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-soft">Parties</h4>
            <div className="grid gap-5 sm:grid-cols-2 sm:gap-6">
              <div className="min-w-0">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted">Buyer</p>
                <DetailRow label="Name" value={active.snapshots?.buyer?.name} strong />
                <DetailRow label="Email" value={active.snapshots?.buyer?.email} />
                <DetailRow label="Phone" value={active.snapshots?.buyer?.phone} />
                <DetailRow label="CNIC" value={active.snapshots?.buyer?.cnicNumber} mono />
              </div>
              <div className="min-w-0">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted">Dealer</p>
                <DetailRow label="Business" value={active.snapshots?.dealer?.businessName} strong />
                <DetailRow label="Representative" value={active.snapshots?.dealer?.contactName} />
                <DetailRow label="Phone" value={active.snapshots?.dealer?.phone} />
                <DetailRow label="Address" value={active.snapshots?.dealer?.address} />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-line p-4 sm:p-5">
            <h4 className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-soft">Financial Breakdown</h4>
            <div className="grid gap-x-8 sm:grid-cols-2">
              <DetailRow label="Original Price" value={formatPKR(fin.originalPrice)} mono />
              {fin.discountAmount > 0 && <DetailRow label="Group-buying Discount" value={`- ${formatPKR(fin.discountAmount)}`} mono />}
              <DetailRow label="Agreed Vehicle Price" value={formatPKR(fin.agreedPrice)} mono />
              {fin.onRoadCharges > 0 && <DetailRow label="On-Road Charges (dealer-stated)" value={formatPKR(fin.onRoadCharges)} mono />}
              {fin.taxes > 0 && <DetailRow label="Applicable Taxes" value={formatPKR(fin.taxes)} mono />}
              {fin.registrationCharges > 0 && <DetailRow label="Registration Charges" value={formatPKR(fin.registrationCharges)} mono />}
              {fin.insuranceCharges > 0 && <DetailRow label="Insurance Charges" value={formatPKR(fin.insuranceCharges)} mono />}
              {fin.deliveryCharges > 0 && <DetailRow label="Delivery Charges" value={formatPKR(fin.deliveryCharges)} mono />}
              {fin.otherMandatoryCharges > 0 && <DetailRow label="Other Additional Charges" value={formatPKR(fin.otherMandatoryCharges)} mono />}
              <DetailRow label="Total Payable" value={formatPKR(fin.totalPayable)} mono strong />
              <DetailRow label="Advance Invoiced" value={formatPKR(fin.amountInvoiced)} mono />
              <DetailRow label="Verified Advance Paid" value={formatPKR(fin.verifiedAdvanceReceived)} mono tone="text-success" />
              <DetailRow label="Verified Remaining Paid" value={formatPKR(fin.verifiedRemainingReceived)} mono tone="text-success" />
              <DetailRow label="Remaining Balance" value={formatPKR(fin.remainingBalance)} mono strong tone="text-accent-dark" />
            </div>
          </section>

          <section className="rounded-xl border border-line p-4 sm:p-5">
            <h4 className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-soft">Vehicle Collection</h4>
            <DetailRow label="Expected Date" value={col.expectedDate ? formatDate(col.expectedDate) : 'TBD'} />
            <DetailRow label="Location" value={col.dealershipLocation} />
            <DetailRow label="Remaining Payment" value={col.remainingPaymentInstructions} />
            <DetailRow label="Required Documents" value={col.requiredDocuments} />
            <DetailRow label="Instructions" value={col.collectionInstructions} />
          </section>

          <p className="rounded-lg bg-canvas p-3 text-[11px] leading-relaxed text-muted">
            Note: This document is a transaction confirmation and handover reference. It is not a substitute for legally required vehicle registration or statutory ownership transfer documents.
          </p>
        </div>
      </Modal>

      <Modal open={reviseOpen} onOpenChange={setReviseOpen} title="Issue Agreement Revision" description="Creates a new versioned agreement while preserving all historical versions." size="md" dismissible>
        <div className="space-y-4">
          <Textarea
            label="Reason for revision"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Updated chassis/engine number and expected collection date"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setReviseOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" disabled={reason.trim().length < 3} loading={revise.isPending} onClick={() => revise.mutate()}>
              Generate Revision
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}
