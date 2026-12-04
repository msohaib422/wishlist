import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Upload, FileText, X, CheckCircle2, Clock, XCircle, ExternalLink, Flag, Star } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import { StatusBadge } from '../../components/ui/Badge'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Textarea } from '../../components/ui/Input'
import { formatINR, formatDate, cn } from '../../lib/utils'
import AdvancePaymentSection from '../../components/finance/AdvancePaymentSection'

const steps = ['initiated', 'pending_dealer_confirmation', 'confirmed', 'evidence_submitted', 'verified']

export default function PurchaseDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [file, setFile] = useState(null)
  const [note, setNote] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelReason, setCancelReason] = useState('')

  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['purchase', id], queryFn: () => api.get(`/purchases/${id}`) })
  const purchase = data?.data?.purchase
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['purchase', id] })

  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData()
      form.append('file', file)
      if (note) form.append('note', note)
      return api.post(`/purchases/${id}/evidence`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
    },
    onSuccess: () => { toast.success('Evidence uploaded'); setFile(null); setNote(''); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Upload failed'),
  })
  const removeEvidence = useMutation({ mutationFn: (eid) => api.delete(`/purchases/${id}/evidence/${eid}`), onSuccess: refresh, onError: (e) => toast.error(e.response?.data?.message || 'Could not remove') })
  const cancel = useMutation({
    mutationFn: () => api.post(`/purchases/${id}/cancel`, { reason: cancelReason }),
    onSuccess: () => { toast.success('Purchase cancelled'); setConfirmCancel(false); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not cancel'),
  })

  if (isLoading) return <LoadingState />
  if (isError || !purchase) return <ErrorState onRetry={refetch} />

  const currentIndex = purchase.status === 'under_verification' ? 3 : steps.indexOf(purchase.status)
  const canUpload = ['confirmed', 'evidence_submitted'].includes(purchase.status)
  const canCancel = !['verified', 'cancelled'].includes(purchase.status)

  return (
    <div className="mx-auto max-w-5xl">
      <button onClick={() => navigate(-1)} className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Back</button>
      <PageHeader eyebrow={`Purchase ${String(purchase._id).slice(-8).toUpperCase()}`} title={purchase.group?.title || 'Purchase'}
        description={`${purchase.vehicle?.manufacturer?.name} ${purchase.vehicle?.model} · ${purchase.dealer?.businessName}`}
        actions={<StatusBadge status={purchase.status} />} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Purchase timeline" subtitle="Every state change is recorded" />
            <CardBody>
              <div className="flex flex-wrap gap-2">
                {steps.map((s, i) => (
                  <div key={s} className={cn('flex-1 rounded-xl border p-3 text-center', i <= currentIndex ? 'border-success/30 bg-success/5' : 'border-line')}>
                    {i < currentIndex ? <CheckCircle2 className="mx-auto h-4 w-4 text-success" /> : i === currentIndex && purchase.status !== 'cancelled' ? <Clock className="mx-auto h-4 w-4 text-accent-dark" /> : <span className="mx-auto block h-4 w-4 rounded-full border-2 border-line" />}
                    <p className="mt-2 text-[10px] font-semibold text-ink">{s.replace(/_/g, ' ')}</p>
                  </div>
                ))}
              </div>
              {purchase.status === 'cancelled' && <div className="mt-4 rounded-xl bg-danger/5 p-3 text-xs text-danger">Cancelled: {purchase.cancelReason}</div>}
              {purchase.adminNote && <div className="mt-4 rounded-xl bg-canvas p-3 text-xs text-muted">Admin note: {purchase.adminNote}</div>}
              {purchase.dealerNote && <div className="mt-3 rounded-xl bg-canvas p-3 text-xs text-muted">Dealer note: {purchase.dealerNote}</div>}
            </CardBody>
          </Card>

          <AdvancePaymentSection purchase={purchase} />

          <Card>
            <CardHeader title="Proof of sale" subtitle="Upload a booking receipt or invoice for admin verification" />
            <CardBody>
              {canUpload && (
                <div className="rounded-2xl border border-dashed border-line bg-canvas/60 p-5 text-center">
                  <Upload className="mx-auto h-6 w-6 text-muted" />
                  <p className="mt-2 text-xs font-semibold text-ink">Choose a receipt or invoice</p>
                  <p className="mt-1 text-[11px] text-muted">JPEG, PNG or PDF · up to 5 MB</p>
                  <input type="file" accept="image/*,.pdf" className="mx-auto mt-4 block max-w-full text-xs" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                  {file && <p className="mt-2 text-xs font-semibold text-accent-dark">{file.name}</p>}
                  <Textarea className="mt-3 text-left" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
                  <Button className="mt-3" loading={upload.isPending} disabled={!file} onClick={() => upload.mutate()}>Upload evidence</Button>
                </div>
              )}
              <div className="mt-4 space-y-3">
                {purchase.evidence?.map((e) => (
                  <div key={e._id ?? e.publicId} className="flex items-center gap-3 rounded-xl border border-line p-3">
                    <FileText className="h-5 w-5 text-muted" />
                    <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-ink">{e.originalName || 'Evidence file'}</p><p className="text-[10px] text-muted">{formatDate(e.uploadedAt)}{e.note ? ` · ${e.note}` : ''}</p></div>
                    <a href={e.url} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink" title="Open"><ExternalLink className="h-4 w-4" /></a>
                    {canUpload && <button onClick={() => removeEvidence.mutate(e._id)} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-danger" title="Remove"><X className="h-4 w-4" /></button>}
                  </div>
                ))}
                {!purchase.evidence?.length && !canUpload && <p className="text-xs text-muted">No evidence uploaded.</p>}
              </div>
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-5">
          <Card>
            <CardHeader title="Summary" />
            <CardBody className="space-y-3 text-xs">
              <div className="flex justify-between"><span className="text-muted">Unit price</span><span className="font-bold text-ink">{formatINR(purchase.unitPrice, true)}</span></div>
              <div className="flex justify-between"><span className="text-muted">Quantity</span><span className="font-bold text-ink">{purchase.quantity}</span></div>
              <div className="flex justify-between border-t border-line pt-3 text-sm"><span className="font-semibold text-ink">Total</span><span className="font-extrabold text-ink">{formatINR(purchase.totalAmount, true)}</span></div>
              <p className="text-[10px] leading-relaxed text-muted">Buyers pay the agreed dealer price only. Wishlist charges dealers a success fee after verified sales.</p>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Dealer" />
            <CardBody>
              <p className="text-sm font-bold text-ink">{purchase.dealer?.businessName}</p>
              <p className="mt-1 text-xs text-muted">{purchase.dealer?.address?.city}, {purchase.dealer?.address?.state}</p>
              {purchase.verifiedAt && <p className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-success"><CheckCircle2 className="h-4 w-4" /> Verified {formatDate(purchase.verifiedAt)}</p>}
            </CardBody>
          </Card>
          {purchase.status === 'verified' && <Button variant="accent" className="w-full" onClick={() => navigate(`/app/reviews?purchase=${purchase._id}`)}><Star className="h-4 w-4" /> Review this purchase</Button>}
          <Button variant="outline" className="w-full" onClick={() => navigate(`/app/reviews?reportPurchase=${purchase._id}`)}><Flag className="h-4 w-4" /> Report an issue</Button>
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
