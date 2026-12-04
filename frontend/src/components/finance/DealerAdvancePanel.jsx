import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, Download, Upload, ExternalLink, Check, X, ReceiptText, LockKeyhole, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { Block, Field, Money } from '../../pages/admin/purchases/shared'
import Button from '../ui/Button'
import { Textarea } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { getErrorMessage, formatDate, formatPKR } from '../../lib/utils'
import AdvanceInvoiceDocument, { AdvancePaymentStatus } from './AdvanceInvoiceDocument'

const STATUS_HINT = {
  awaiting_payment: 'Waiting for the buyer to transfer the advance and upload evidence.',
  verification_pending: 'Payment evidence submitted — review and decide.',
  verified: 'Advance payment verified. This does not complete the purchase.',
  rejected: 'Evidence rejected. The buyer may submit corrected evidence.',
}

export default function DealerAdvancePanel({ purchase, invoice, onChanged }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const { data: configData } = useQuery({
    queryKey: ['dealer', 'advance-settings'],
    queryFn: () => api.get('/dealers/advance-settings'),
    staleTime: 30000,
  })
  const config = configData?.data?.config
  const purchaseId = purchase?._id

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['dealer-purchase', purchaseId] })
    queryClient.invalidateQueries({ queryKey: ['purchases', 'dealer'] })
    queryClient.invalidateQueries({ queryKey: ['purchase', purchaseId] })
    queryClient.invalidateQueries({ queryKey: ['notifications'] })
    onChanged?.()
  }

  const generate = useMutation({
    mutationFn: () => api.post(`/purchases/${purchaseId}/advance-invoice`, {}),
    onSuccess: () => { toast.success('Advance invoice generated and buyer notified'); refresh() },
    onError: (e) => toast.error(getErrorMessage(e)),
  })
  const decide = useMutation({
    mutationFn: (decision) => api.patch(`/purchases/${purchaseId}/advance-invoice/verification`, { decision, note }),
    onSuccess: (res) => {
      toast.success(decide.variables === 'verified' ? 'Advance payment verified' : 'Evidence rejected')
      setNote('')
      refresh()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const download = async () => {
    try {
      const blob = await api.get(`/purchases/${purchaseId}/advance-invoice/pdf`, { responseType: 'blob' })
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
    const canGenerateStatus = ['pending_dealer_confirmation', 'confirmed'].includes(purchase?.status)
    const price = Number(purchase?.quotationSnapshot?.finalPrice ?? purchase?.totalAmount ?? 0)
    const percent = config?.effectivePercent || config?.admin?.defaultPercent
    return (
      <Block title="Advance payment invoice" note="Issued individually to this buyer">
        <div className="rounded-xl border border-dashed border-line bg-canvas/50 p-4">
          <div className="flex items-start gap-3">
            <ReceiptText className="mt-0.5 h-5 w-5 shrink-0 text-muted" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-ink">No advance invoice issued yet</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">Generate an invoice to request the advance payment. The amount is calculated automatically from the agreed vehicle price and your configured percentage.</p>
              {canGenerateStatus && price > 0 && percent > 0 && (
                <p className="mt-2 text-[11px] font-semibold text-ink">
                  {formatPKR(price)} × {percent}% = <span className="text-accent-dark">{formatPKR(Math.round(price * percent) / 100)}</span> advance
                </p>
              )}
              {config && !config.canGenerate && (
                <p className="mt-2 inline-flex items-start gap-1.5 text-[11px] font-medium text-warning">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {!config.admin?.featureEnabled
                    ? 'Advance payments are disabled by the platform administrator.'
                    : !config.enabled
                      ? 'Enable advance payments in your dealer settings first.'
                      : !config.bankComplete
                        ? 'Complete your bank details in dealer settings first.'
                        : 'Your configured percentage is invalid — review dealer settings.'}
                </p>
              )}
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <Button size="sm" variant="accent" disabled={!config?.canGenerate || !canGenerateStatus} loading={generate.isPending} onClick={() => generate.mutate()}>
              <ReceiptText className="h-3.5 w-3.5" /> Generate advance invoice
            </Button>
          </div>
        </div>
      </Block>
    )
  }

  const evidence = (invoice.evidence || []).filter((e) => e.status !== 'superseded')
  const reviewable = invoice.paymentStatus === 'verification_pending'

  return (
    <>
      <Block title="Advance payment invoice" note={`${invoice.invoiceNumber} · ${formatDate(invoice.issuedAt || invoice.createdAt)}`}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line bg-canvas/50 p-3">
            <div>
              <div className="flex flex-wrap items-center gap-2"><AdvancePaymentStatus status={invoice.paymentStatus} /><span className="font-mono text-[10px] text-muted">{String(invoice.purchase).slice(-8).toUpperCase()}</span></div>
              <p className="mt-2 text-[11px] text-muted">{STATUS_HINT[invoice.paymentStatus] || ''}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setOpen(true)}><FileText className="h-3.5 w-3.5" /> View</Button>
              <Button size="sm" variant="outline" onClick={download}><Download className="h-3.5 w-3.5" /> PDF</Button>
            </div>
          </div>

          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
            <Field label="Original price"><Money value={invoice.originalPrice} currency={invoice.currency} /></Field>
            <Field label="Advance %">{Number(invoice.advancePercent)}%</Field>
            <Field label="Advance amount"><span className="text-accent-dark"><Money value={invoice.advanceAmount} currency={invoice.currency} /></span></Field>
            <Field label="Remaining balance"><Money value={invoice.remainingBalance} currency={invoice.currency} /></Field>
            <Field label="Buyer">{invoice.snapshots?.buyer?.name || '—'}</Field>
            <Field label="Bank">{invoice.snapshots?.dealer?.bank?.bankName || '—'}</Field>
          </div>

          {invoice.verification?.note && (
            <div className={`rounded-xl border p-3 text-[11px] ${invoice.paymentStatus === 'rejected' ? 'border-danger/20 bg-danger/5 text-danger' : 'border-success/20 bg-success/5 text-success'}`}>
              <span className="font-bold uppercase tracking-wide">Dealer note:</span> {invoice.verification.note}
            </div>
          )}

          <div className="border-t border-line pt-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Submitted evidence</p>
            <div className="mt-2 space-y-2">
              {evidence.map((e) => (
                <div key={e._id || e.publicId} className="flex items-center justify-between gap-3 border border-line px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-bold text-ink">{e.originalName || 'Payment evidence'}</p>
                    <p className="text-[10px] text-muted">{formatDate(e.uploadedAt)}{e.note ? ` · ${e.note}` : ''}</p>
                  </div>
                  <a href={e.url} target="_blank" rel="noreferrer" title="Open evidence" className="text-muted hover:text-ink"><ExternalLink className="h-4 w-4" /></a>
                </div>
              ))}
              {!evidence.length && (
                <p className="inline-flex items-center gap-1.5 text-[11px] text-muted"><Upload className="h-3.5 w-3.5" /> No evidence submitted yet.</p>
              )}
            </div>

            {reviewable && (
              <div className="mt-4 space-y-3 border-t border-line pt-4">
                <Textarea label="Note (required to reject)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a reason if you are rejecting this evidence" />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="danger" disabled={note.trim().length < 3} loading={decide.isPending && decide.variables === 'rejected'} onClick={() => decide.mutate('rejected')}><X className="h-3.5 w-3.5" /> Reject evidence</Button>
                  <Button size="sm" variant="accent" loading={decide.isPending && decide.variables === 'verified'} onClick={() => decide.mutate('verified')}><Check className="h-3.5 w-3.5" /> Verify payment</Button>
                </div>
              </div>
            )}
            {!reviewable && invoice.paymentStatus === 'verified' && (
              <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-success"><LockKeyhole className="h-3.5 w-3.5" /> Verified — the purchase itself remains separate and unchanged.</p>
            )}
          </div>
        </div>
      </Block>

      <Modal open={open} onOpenChange={setOpen} dismissible size="xl" title={`Invoice ${invoice.invoiceNumber}`} description="Advance payment invoice · snapshot document">
        <AdvanceInvoiceDocument invoice={invoice} />
      </Modal>
    </>
  )
}
