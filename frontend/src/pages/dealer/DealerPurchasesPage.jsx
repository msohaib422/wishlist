import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ShoppingCart, Check, XCircle, Upload, ExternalLink, FileText, Search, Download } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader, Pagination } from '../../components/ui/Misc'
import VerificationRequiredNotice from '../../components/VerificationRequiredNotice'
import DataTable from '../../components/ui/DataTable'
import { Modal } from '../../components/ui/Modal'
import { Select, Input, Textarea } from '../../components/ui/Input'
import { EmptyState, ErrorState } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import { formatPKR, formatDate, formatDateTime } from '../../lib/utils'
import { PurchaseStatus, Money, Field, Block, documentLabel, STATUS_OPTIONS } from '../admin/purchases/shared'
import DealerAdvancePanel from '../../components/finance/DealerAdvancePanel'
import { AdvancePaymentStatus } from '../../components/finance/AdvanceInvoiceDocument'

const DOC_TYPES = ['sales_receipt', 'payment_receipt', 'bank_transfer', 'delivery_document', 'signed_agreement', 'other']

function DealerDetail({ open, onOpenChange, id }) {
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['dealer-purchase', id], queryFn: () => api.get(`/purchases/${id}`), enabled: Boolean(open && id) })
  const p = data?.data?.purchase
  const [reason, setReason] = useState('')
  const [files, setFiles] = useState([])
  const [docType, setDocType] = useState('sales_receipt')
  const [description, setDescription] = useState('')

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['dealer-purchase', id] })
    queryClient.invalidateQueries({ queryKey: ['purchases', 'dealer'] })
  }
  const decline = useMutation({
    mutationFn: () => api.post(`/purchases/${id}/decline`, { reason }),
    onSuccess: () => { toast.success('Purchase declined with a recorded reason'); setReason(''); refresh(); onOpenChange(false) },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not decline'),
  })
  const evidence = useMutation({
    mutationFn: () => {
      const form = new FormData()
      files.forEach((f) => form.append('files', f))
      form.append('documentType', docType)
      if (description) form.append('description', description)
      return api.post(`/purchases/${id}/evidence/batch`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
    },
    onSuccess: () => { toast.success('Evidence submitted'); setFiles([]); setDescription(''); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not upload evidence'),
  })

  const download = async () => {
    try {
      const blob = await api.get(`/purchases/${id}/invoice/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `${p.invoice?.invoiceNumber || 'invoice'}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) { toast.error(e.response?.data?.message || 'Could not download invoice') }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Purchase request" description={p ? String(p._id) : ''} size="lg" dismissible>
      {!p ? <p className="py-10 text-center text-sm text-muted">{isLoading ? 'Loading…' : 'Purchase not found.'}</p> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border border-line bg-canvas/50 p-4">
            <div><div className="flex items-center gap-2"><PurchaseStatus status={p.status} /><span className="font-mono text-[10px] text-muted">{String(p._id).slice(-8).toUpperCase()}</span></div><h3 className="mt-2 text-base font-bold text-ink">{p.group?.title}</h3><p className="text-xs text-muted">Buyer {p.buyer?.name || '—'} · {formatDateTime(p.createdAt)}</p></div>
            <div className="text-right"><p className="text-[10px] uppercase tracking-wider text-muted">Agreed amount</p><p className="font-mono text-lg font-bold text-ink"><Money value={p.totalAmount} currency={p.agreedTerms?.currency} /></p></div>
          </div>

          <Block title="Quotation & delivery">
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3">
              <Field label="Quotation reference"><span className="font-mono text-[11px]">{String(p.offer?._id || p.offer || '').slice(-8).toUpperCase()}</span></Field>
              <Field label="Quotation version">v{p.quotationSnapshot?.revision || 1}</Field>
              <Field label="Quantity">{p.quantity}</Field>
              <Field label="Delivery (days)">{p.quotationSnapshot?.deliveryDays ?? '—'}</Field>
              <Field label="Estimated timeframe">{p.quotationSnapshot?.estimatedDeliveryTimeframe || '—'}</Field>
              <Field label="Availability">{p.quotationSnapshot?.availability || '—'}</Field>
            </div>
          </Block>

          <DealerAdvancePanel purchase={p} invoice={p.advanceInvoice} onChanged={refresh} />

          <Block title="Transaction evidence" note={`${(p.evidence || []).length} document(s)`}>
            {p.evidence?.length ? (
              <ul className="space-y-2">
                {p.evidence.map((e) => (
                  <li key={e._id} className="flex items-center justify-between gap-3 border border-line px-3 py-2">
                    <div className="min-w-0"><p className="truncate text-xs font-bold text-ink">{e.originalName}</p><p className="text-[10px] text-muted">{documentLabel(e.documentType)} · {formatDateTime(e.uploadedAt)}{e.status === 'superseded' ? ' · superseded' : ''}</p></div>
                    <a href={e.url} target="_blank" rel="noreferrer" className="text-muted hover:text-ink"><ExternalLink className="h-4 w-4" /></a>
                  </li>
                ))}
              </ul>
            ) : <p className="text-xs text-muted">No documents submitted yet.</p>}

            {['confirmed', 'evidence_submitted'].includes(p.status) && (
              <div className="mt-4 space-y-3 border-t border-line pt-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select label="Document type" value={docType} onChange={(e) => setDocType(e.target.value)}>{DOC_TYPES.map((t) => <option key={t} value={t}>{documentLabel(t)}</option>)}</Select>
                  <Input label="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. cleared payment screenshot" />
                </div>
                <input type="file" multiple accept="image/*,.pdf" onChange={(e) => setFiles([...(e.target.files || [])])} className="block w-full text-xs" />
                <div className="flex justify-end"><Button size="sm" variant="accent" loading={evidence.isPending} disabled={!files.length} onClick={() => evidence.mutate()}><Upload className="h-3.5 w-3.5" /> Submit evidence</Button></div>
              </div>
            )}
          </Block>

          {p.invoice && (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-emerald-200 bg-emerald-50 px-4 py-3">
              <div><p className="text-xs font-bold text-emerald-800">Dealer invoice · {p.invoice.invoiceNumber}</p><p className="text-[11px] text-emerald-700">Issued {formatDate(p.invoice.generatedAt)} · {formatPKR(p.invoice.totalPayable, true)}</p></div>
              <Button size="sm" variant="outline" onClick={download}><Download className="h-3.5 w-3.5" /> Download PDF</Button>
            </div>
          )}

          {p.status === 'pending_dealer_confirmation' && (
            <div className="space-y-3 border-t border-line pt-4">
              <Textarea label="Reason if declining" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why can this purchase not be fulfilled?" />
              <div className="flex justify-end gap-2"><Button size="sm" variant="danger" disabled={reason.trim().length < 3} loading={decline.isPending} onClick={() => decline.mutate()}><XCircle className="h-3.5 w-3.5" /> Decline with reason</Button></div>
            </div>
          )}
          {(p.cancelReason || p.declineReason) && <p className="border border-line bg-canvas p-3 text-xs text-muted">Reason: {p.cancelReason || p.declineReason}</p>}
        </div>
      )}
    </Modal>
  )
}

export default function DealerPurchasesPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [detailId, setDetailId] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()

  // Notification links open the relevant purchase directly in the dealer panel.
  useEffect(() => {
    const target = searchParams.get('purchase')
    if (target) setDetailId(target)
  }, [searchParams])

  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['purchases', 'dealer', page, status, search],
    queryFn: () => api.get(`/purchases/dealer/list?page=${page}&limit=10${status ? `&status=${status}` : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`),
    placeholderData: (prev) => prev,
  })
  const confirm = useMutation({
    mutationFn: (id) => api.patch(`/purchases/${id}/confirm`, {}),
    onSuccess: () => { toast.success('Purchase confirmed'); queryClient.invalidateQueries({ queryKey: ['purchases'] }) },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not confirm'),
  })

  const columns = [
    { key: 'group', header: 'Group / buyer', render: (r) => <div><p className="text-xs font-bold text-ink">{r.group?.title}</p><p className="text-[11px] text-muted">Buyer {r.buyer?.name || '—'}</p></div> },
    { key: 'vehicle', header: 'Vehicle', render: (r) => `${r.vehicle?.manufacturer?.name || ''} ${r.vehicle?.model || ''}` },
    { key: 'amount', header: 'Amount', render: (r) => <span className="font-bold text-ink">{formatPKR(r.totalAmount, true)}</span> },
    { key: 'date', header: 'Created', render: (r) => formatDate(r.createdAt) },
    { key: 'evidence', header: 'Evidence', render: (r) => <span className="inline-flex items-center gap-1 text-[11px]"><FileText className="h-3.5 w-3.5" />{r.evidence?.length || 0}</span> },
    { key: 'status', header: 'Status', render: (r) => <PurchaseStatus status={r.status} /> },
    { key: 'advance', header: 'Advance', render: (r) => r.advanceInvoice ? <AdvancePaymentStatus status={r.advanceInvoice.paymentStatus} /> : <span className="text-[11px] text-muted">Awaiting invoice</span> },
    {
      key: 'actions', header: 'Action', render: (r) => r.status === 'pending_dealer_confirmation' ? (
        <Button size="sm" variant="accent" loading={confirm.isPending && confirm.variables === r._id} onClick={(e) => { e.stopPropagation(); confirm.mutate(r._id) }}><Check className="h-3.5 w-3.5" /> Confirm</Button>
      ) : <span className="text-[11px] text-muted">View →</span>,
    },
  ]

  return (
    <div>
      <PageHeader eyebrow="Orders" title="Purchases" description="Review purchase requests, confirm or decline them, and submit transaction evidence for verification." />
      <VerificationRequiredNotice />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder="Search group…" className="h-10 w-full border border-line bg-surface pl-9 pr-3 text-xs outline-none focus:border-ink" />
        </div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="h-10 border border-line bg-surface px-3 text-xs outline-none">
          <option value="">All statuses</option>{STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>
      {isError ? <ErrorState onRetry={refetch} /> : (data?.data?.length || 0) > 0 ? (
        <div className="border border-line bg-surface">
          <DataTable columns={columns} data={data.data} loading={isFetching} onRowClick={(r) => setDetailId(r._id)} />
          <Pagination meta={data.meta} onPage={setPage} />
        </div>
      ) : <EmptyState icon={ShoppingCart} title="No purchases yet" description="Purchases against your selected offers will appear here." />}
      <DealerDetail open={Boolean(detailId)} onOpenChange={(v) => {
        if (!v) {
          setDetailId(null)
          if (searchParams.has('purchase')) {
            const next = new URLSearchParams(searchParams)
            next.delete('purchase')
            setSearchParams(next, { replace: true })
          }
        }
      }} id={detailId} />
    </div>
  )
}
