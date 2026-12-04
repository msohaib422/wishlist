import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FileText, Download, Upload, ExternalLink, CheckCircle2, Clock, XCircle, Info } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { Card, CardHeader, CardBody } from '../ui/Card'
import { Modal } from '../ui/Modal'
import Button from '../ui/Button'
import { Textarea } from '../ui/Input'
import { getErrorMessage, formatDate, formatPKR } from '../../lib/utils'
import AdvanceInvoiceDocument, { AdvancePaymentStatus } from './AdvanceInvoiceDocument'

const STATUS_HINT = {
  awaiting_payment: {
    icon: Clock,
    tone: 'text-warning',
    text: 'Transfer the advance amount to the dealer’s bank account, then upload your payment receipt below.',
  },
  verification_pending: {
    icon: Clock,
    tone: 'text-info',
    text: 'Your evidence was submitted. The dealer will verify it shortly.',
  },
  verified: {
    icon: CheckCircle2,
    tone: 'text-success',
    text: 'Your advance payment has been verified by the dealer.',
  },
  rejected: {
    icon: XCircle,
    tone: 'text-danger',
    text: 'Your evidence was rejected. Review the dealer’s note and submit corrected evidence.',
  },
}

export default function AdvancePaymentSection({ purchase }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState(null)
  const [note, setNote] = useState('')
  const invoice = purchase?.advanceInvoice
  const id = purchase?._id

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['purchase', id] })
    queryClient.invalidateQueries({ queryKey: ['purchases'] })
    queryClient.invalidateQueries({ queryKey: ['notifications'] })
  }

  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData()
      form.append('file', file)
      if (note) form.append('note', note)
      return api.post(`/purchases/${id}/advance-invoice/evidence`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
    },
    onSuccess: () => { toast.success('Payment evidence submitted'); setFile(null); setNote(''); refresh() },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const download = async () => {
    try {
      const blob = await api.get(`/purchases/${id}/advance-invoice/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `${invoice?.invoiceNumber || 'advance-invoice'}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(getErrorMessage(e))
    }
  }

  if (!invoice) {
    return (
      <Card>
        <CardHeader title="Advance payment" subtitle="Issued by your dealer after your purchase request is received" />
        <CardBody>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-line bg-canvas/50 p-4">
            <Info className="h-5 w-5 text-muted" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-ink">Awaiting invoice</p>
              <p className="mt-0.5 text-[11px] text-muted">Your dealer will issue an advance payment invoice with their bank details. You will be notified when it is ready.</p>
            </div>
            <span className="rounded-md bg-canvas px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-muted">Awaiting invoice</span>
          </div>
        </CardBody>
      </Card>
    )
  }

  const hint = STATUS_HINT[invoice.paymentStatus] || STATUS_HINT.awaiting_payment
  const HintIcon = hint.icon
  const canUpload = ['awaiting_payment', 'rejected'].includes(invoice.paymentStatus)
  const evidence = (invoice.evidence || []).filter((e) => e.status !== 'superseded')

  return (
    <>
      <Card>
        <CardHeader
          title="Advance payment"
          subtitle={`Invoice ${invoice.invoiceNumber} · issued ${formatDate(invoice.issuedAt || invoice.createdAt)}`}
          action={<AdvancePaymentStatus status={invoice.paymentStatus} />}
        />
        <CardBody className="space-y-4">
          <div className={`flex items-start gap-3 rounded-xl border border-line bg-canvas/50 p-3 ${hint.tone}`}>
            <HintIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold">{hint.text}</p>
              {invoice.paymentStatus === 'rejected' && invoice.verification?.note && (
                <p className="mt-1 text-[11px] font-medium text-danger">Dealer note: {invoice.verification.note}</p>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Advance amount</p>
              <p className="mt-1 text-base font-extrabold tabular-nums text-ink">{formatPKR(invoice.advanceAmount)}</p>
            </div>
            <div className="rounded-xl border border-line p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Advance percentage</p>
              <p className="mt-1 text-base font-extrabold tabular-nums text-ink">{Number(invoice.advancePercent)}%</p>
            </div>
            <div className="rounded-xl border border-line p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Remaining balance</p>
              <p className="mt-1 text-base font-extrabold tabular-nums text-ink">{formatPKR(invoice.remainingBalance)}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}><FileText className="h-3.5 w-3.5" /> View invoice</Button>
            <Button variant="outline" size="sm" onClick={download}><Download className="h-3.5 w-3.5" /> Download PDF</Button>
          </div>

          <div className="border-t border-line pt-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">Dealer bank details</p>
            <div className="mt-2 grid gap-x-5 gap-y-2 text-[12px] sm:grid-cols-2">
              <p><span className="text-muted">Bank: </span><span className="font-semibold text-ink">{invoice.snapshots?.dealer?.bank?.bankName || '—'}</span></p>
              <p><span className="text-muted">Account holder: </span><span className="font-semibold text-ink">{invoice.snapshots?.dealer?.bank?.accountHolderName || '—'}</span></p>
              <p><span className="text-muted">Account number: </span><span className="font-mono font-semibold text-ink">{invoice.snapshots?.dealer?.bank?.accountNumber || '—'}</span></p>
              <p><span className="text-muted">IBAN: </span><span className="font-mono font-semibold text-ink">{invoice.snapshots?.dealer?.bank?.iban || '—'}</span></p>
            </div>
            {invoice.snapshots?.dealer?.bank?.paymentInstructions && (
              <p className="mt-2 whitespace-pre-line text-[11px] leading-relaxed text-muted">{invoice.snapshots.dealer.bank.paymentInstructions}</p>
            )}
          </div>

          <div className="border-t border-line pt-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">Payment evidence</p>
            {canUpload && (
              <div className="mt-3 rounded-xl border border-dashed border-line bg-canvas/50 p-4">
                <input type="file" accept="image/jpeg,image/png,application/pdf" className="block w-full text-xs" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                {file && <p className="mt-2 text-[11px] font-semibold text-accent-dark">{file.name}</p>}
                <Textarea className="mt-3 text-left" rows={2} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="mt-3 flex justify-end">
                  <Button size="sm" variant="accent" disabled={!file} loading={upload.isPending} onClick={() => upload.mutate()}>
                    <Upload className="h-3.5 w-3.5" /> {invoice.paymentStatus === 'rejected' ? 'Resubmit evidence' : 'Submit evidence'}
                  </Button>
                </div>
              </div>
            )}
            <div className="mt-3 space-y-2">
              {evidence.map((e) => (
                <div key={e._id || e.publicId} className="flex items-center gap-3 rounded-xl border border-line p-3">
                  <FileText className="h-4 w-4 shrink-0 text-muted" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold text-ink">{e.originalName || 'Payment evidence'}</p>
                    <p className="text-[10px] text-muted">{formatDate(e.uploadedAt)}{e.note ? ` · ${e.note}` : ''}</p>
                  </div>
                  <a href={e.url} target="_blank" rel="noreferrer" title="Open evidence" className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink"><ExternalLink className="h-4 w-4" /></a>
                </div>
              ))}
              {!evidence.length && <p className="text-[11px] text-muted">No payment evidence submitted yet.</p>}
            </div>
          </div>
        </CardBody>
      </Card>

      <Modal open={open} onOpenChange={setOpen} dismissible size="xl" title={`Invoice ${invoice.invoiceNumber}`} description="Advance payment invoice · snapshot document">
        <div className="-mx-2 -my-2 sm:mx-0 sm:my-0">
          <AdvanceInvoiceDocument invoice={invoice} />
        </div>
      </Modal>
    </>
  )
}
