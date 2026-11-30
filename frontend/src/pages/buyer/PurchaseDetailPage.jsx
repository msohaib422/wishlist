import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Upload, FileText, X, CheckCircle2, Clock, XCircle, ExternalLink, Download, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Textarea, Select, Input } from '../../components/ui/Input'
import { formatINR, formatDate, formatDateTime, cn } from '../../lib/utils'
import { PurchaseStatus, documentLabel } from '../admin/purchases/shared'

const steps = ['initiated', 'pending_dealer_confirmation', 'confirmed', 'evidence_submitted', 'under_verification', 'verified']
const DOC_TYPES = ['sales_receipt', 'payment_receipt', 'bank_transfer', 'delivery_document', 'signed_agreement', 'other']

async function downloadInvoice(id, name) {
  const blob = await api.get(`/purchases/${id}/invoice/pdf`, { responseType: 'blob' })
  const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${name || 'invoice'}.pdf`
  a.click()
  URL.revokeObjectURL(url)
}

export default function PurchaseDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [files, setFiles] = useState([])
  const [note, setNote] = useState('')
  const [docType, setDocType] = useState('sales_receipt')
  const [description, setDescription] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelReason, setCancelReason] = useState('')

  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['purchase', id], queryFn: () => api.get(`/purchases/${id}`) })
  const purchase = data?.data?.purchase
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['purchase', id] })

  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData()
      files.forEach((f) => form.append('files', f))
      form.append('documentType', docType)
      if (note) form.append('note', note)
      if (description) form.append('description', description)
      return api.post(`/purchases/${id}/evidence/batch`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
    },
    onSuccess: () => { toast.success('Evidence submitted'); setFiles([]); setNote(''); setDescription(''); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Upload failed'),
  })
  const supersede = useMutation({ mutationFn: (eid) => api.delete(`/purchases/${id}/evidence/${eid}`), onSuccess: refresh, onError: (e) => toast.error(e.response?.data?.message || 'Could not update document') })
  const cancel = useMutation({
    mutationFn: () => api.post(`/purchases/${id}/cancel`, { reason: cancelReason }),
    onSuccess: () => { toast.success('Purchase cancelled'); setConfirmCancel(false); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not cancel'),
  })

  if (isLoading) return <LoadingState />
  if (isError || !purchase) return <ErrorState onRetry={refetch} />

  const currentIndex = purchase.status === 'under_verification' ? 4 : steps.indexOf(purchase.status)
  const canUpload = ['confirmed', 'evidence_submitted'].includes(purchase.status)
  const canCancel = !['verified', 'cancelled'].includes(purchase.status)
  const needsResubmission = purchase.verification?.decision === 'requested_info'

  return (
    <div className="mx-auto max-w-5xl">
      <button onClick={() => navigate(-1)} className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Back</button>
      <PageHeader eyebrow={`Purchase ${String(purchase._id).slice(-8).toUpperCase()}`} title={purchase.group?.title || 'Purchase'}
        description={`${purchase.vehicle?.manufacturer?.name} ${purchase.vehicle?.model} · ${purchase.dealer?.businessName}`}
        actions={<PurchaseStatus status={purchase.status} />} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Purchase timeline" subtitle="Every state change is recorded" />
            <CardBody>
              <div className="flex flex-wrap gap-1.5">
                {steps.map((s, i) => (
                  <div key={s} className={cn('min-w-[110px] flex-1 border p-2.5 text-center', i <= currentIndex ? 'border-success/30 bg-success/5' : 'border-line')}>
                    {i < currentIndex ? <CheckCircle2 className="mx-auto h-4 w-4 text-success" /> : i === currentIndex && purchase.status !== 'cancelled' ? <Clock className="mx-auto h-4 w-4 text-accent-dark" /> : <span className="mx-auto block h-4 w-4 rounded-full border-2 border-line" />}
                    <p className="mt-2 text-[10px] font-semibold text-ink">{s.replace(/_/g, ' ')}</p>
                  </div>
                ))}
              </div>
              {purchase.status === 'cancelled' && <div className="mt-4 bg-danger/5 p-3 text-xs text-danger">Cancelled: {purchase.cancelReason || purchase.declineReason || '—'}</div>}
              {purchase.verification?.notes && <div className="mt-4 bg-canvas p-3 text-xs text-muted">Review note: {purchase.verification.notes}</div>}
              {purchase.dealerNote && <div className="mt-3 bg-canvas p-3 text-xs text-muted">Dealer note: {purchase.dealerNote}</div>}
            </CardBody>
          </Card>

          {needsResubmission && (
            <div className="flex gap-3 border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <div><p className="font-bold">Additional evidence requested</p><p className="mt-1">{purchase.verification.requestReason}</p><p className="mt-1 text-amber-700">You can submit further documents below. Previously submitted files are retained.</p></div>
            </div>
          )}

          <Card>
            <CardHeader title="Proof of sale" subtitle="Receipts, transfer proofs, delivery documents or signed agreements" />
            <CardBody>
              {canUpload && (
                <div className="border border-dashed border-line bg-canvas/60 p-5">
                  <Upload className="h-5 w-5 text-muted" />
                  <p className="mt-2 text-xs font-semibold text-ink">Choose one or more documents</p>
                  <p className="mt-1 text-[11px] text-muted">JPEG, PNG or PDF · up to 5 MB each · 10 files maximum</p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Select label="Document type" value={docType} onChange={(e) => setDocType(e.target.value)}>{DOC_TYPES.map((t) => <option key={t} value={t}>{documentLabel(t)}</option>)}</Select>
                    <Input label="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. cleared transfer screenshot" />
                  </div>
                  <input type="file" multiple accept="image/*,.pdf" onChange={(e) => setFiles([...(e.target.files || [])])} className="mt-4 block max-w-full text-xs" />
                  {files.length > 0 && <p className="mt-2 text-xs font-semibold text-accent-dark">{files.length} file(s) selected</p>}
                  <Textarea className="mt-3 text-left" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
                  <Button className="mt-3" loading={upload.isPending} disabled={!files.length} onClick={() => upload.mutate()}>Upload evidence</Button>
                </div>
              )}
              <div className="mt-4 space-y-2">
                {purchase.evidence?.map((e) => (
                  <div key={e._id || e.publicId} className={cn('flex items-center gap-3 border p-3', e.status === 'superseded' ? 'border-line bg-canvas/50 opacity-60' : 'border-line')}>
                    <FileText className="h-5 w-5 shrink-0 text-muted" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{e.originalName || 'Evidence file'}</p>
                      <p className="text-[10px] text-muted">{documentLabel(e.documentType)} · {formatDateTime(e.uploadedAt)}{e.description ? ` · ${e.description}` : ''}{e.status === 'superseded' ? ' · superseded' : ''}</p>
                    </div>
                    <a href={e.url} target="_blank" rel="noreferrer" className="p-2 text-muted hover:text-ink" title="Open"><ExternalLink className="h-4 w-4" /></a>
                    {canUpload && e.status !== 'superseded' && <button onClick={() => supersede.mutate(e._id)} className="p-2 text-muted hover:text-danger" title="Supersede (kept for record)"><X className="h-4 w-4" /></button>}
                  </div>
                ))}
                {!purchase.evidence?.length && !canUpload && <p className="text-xs text-muted">No evidence uploaded.</p>}
              </div>
            </CardBody>
          </Card>

          {purchase.activity?.length > 0 && (
            <Card>
              <CardHeader title="Activity" subtitle="Chronological, from recorded events" />
              <CardBody>
                <ol className="space-y-2">
                  {purchase.activity.map((event, i) => (
                    <li key={`${event.action}-${i}`} className="flex justify-between gap-3 border-b border-line/60 pb-2 text-xs last:border-0">
                      <span className="font-medium text-ink">{String(event.action || '').replace(/_/g, ' ')}</span>
                      <span className="shrink-0 text-muted">{formatDateTime(event.at)}</span>
                    </li>
                  ))}
                </ol>
              </CardBody>
            </Card>
          )}
        </div>

        <aside className="space-y-5">
          <Card>
            <CardHeader title="Summary" />
            <CardBody className="space-y-3 text-xs">
              <div className="flex justify-between"><span className="text-muted">Unit price</span><span className="font-bold text-ink">{formatINR(purchase.unitPrice, true)}</span></div>
              <div className="flex justify-between"><span className="text-muted">Quantity</span><span className="font-bold text-ink">{purchase.quantity}</span></div>
              <div className="flex justify-between border-t border-line pt-3 text-sm"><span className="font-semibold text-ink">Total</span><span className="font-extrabold text-ink">{formatINR(purchase.totalAmount, true)}</span></div>
              <p className="text-[10px] leading-relaxed text-muted">Amounts are snapshotted from the selected quotation. Later quotation revisions never alter this purchase.</p>
            </CardBody>
          </Card>

          {purchase.invoice && (
            <Card>
              <CardHeader title="Dealer invoice" />
              <CardBody className="space-y-3 text-xs">
                <p className="font-mono font-bold text-ink">{purchase.invoice.invoiceNumber}</p>
                <div className="flex justify-between"><span className="text-muted">Total payable</span><span className="font-bold text-ink">{formatINR(purchase.invoice.totalPayable, true)}</span></div>
                <p className="text-[10px] text-muted">Issued {formatDate(purchase.invoice.generatedAt)} · immutable record</p>
                <Button size="sm" variant="outline" className="w-full" onClick={() => downloadInvoice(id, purchase.invoice.invoiceNumber).catch((e) => toast.error(e.response?.data?.message || 'Download failed'))}><Download className="h-3.5 w-3.5" /> Download PDF</Button>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Dealer" />
            <CardBody>
              <p className="text-sm font-bold text-ink">{purchase.dealer?.businessName}</p>
              <p className="mt-1 text-xs text-muted">{purchase.dealer?.address?.city}, {purchase.dealer?.address?.state}</p>
              {purchase.verifiedAt && <p className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-success"><CheckCircle2 className="h-4 w-4" /> Verified {formatDate(purchase.verifiedAt)}</p>}
            </CardBody>
          </Card>

          {canCancel && (
            <Button variant="outline" className="w-full text-danger" onClick={() => setConfirmCancel(true)}><XCircle className="h-4 w-4" /> Cancel purchase</Button>
          )}
        </aside>
      </div>

      <ConfirmDialog open={confirmCancel} onOpenChange={setConfirmCancel} title="Cancel this purchase?" description="This cannot be undone. Provide a short reason." confirmLabel="Cancel purchase" destructive loading={cancel.isPending} onConfirm={() => cancel.mutate()}>
        <Textarea placeholder="Reason for cancellation" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
      </ConfirmDialog>
    </div>
  )
}
