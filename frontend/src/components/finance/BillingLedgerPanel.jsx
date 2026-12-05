import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ReceiptText, CheckCircle2, Clock, CircleDollarSign, Search, Download,
  Plus, ExternalLink, ShieldCheck, XCircle, FileText,
} from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { StatCard } from '../ui/Card'
import { Badge } from '../ui/Badge'
import Button from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Input, Select, Textarea } from '../ui/Input'
import { Pagination } from '../ui/Misc'
import { EmptyState, ErrorState, LoadingState } from '../ui/States'
import { formatDate, formatDateTime, formatPKR, getErrorMessage } from '../../lib/utils'

const VERIFY_TONE = {
  verified: 'success',
  pending_verification: 'warning',
  rejected: 'danger',
}

async function downloadBlob(url, filename) {
  const blob = await api.get(url, { responseType: 'blob' })
  const href = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(href)
}

export default function BillingLedgerPanel({ role = 'buyer' }) {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [selectedPurchaseId, setSelectedPurchaseId] = useState(null)
  const [payOpen, setPayOpen] = useState(false)
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState('bank_transfer')
  const [payRef, setPayRef] = useState('')
  const [payNotes, setPayNotes] = useState('')
  const [payFile, setPayFile] = useState(null)
  const [verifyNote, setVerifyNote] = useState('')

  const { data: summaryData } = useQuery({
    queryKey: ['billing-ledger-summary', role],
    queryFn: () => api.get('/billing/summary'),
  })

  const { data: recordsData, isLoading, isError, refetch } = useQuery({
    queryKey: ['billing-ledger-records', role, page, search],
    queryFn: () => api.get(`/billing/records?page=${page}&limit=10${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''}`),
    placeholderData: (prev) => prev,
  })

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ['billing-ledger-record', selectedPurchaseId],
    queryFn: () => api.get(`/billing/records/${selectedPurchaseId}`),
    enabled: Boolean(selectedPurchaseId),
  })

  const summary = summaryData?.data?.summary || {}
  const records = recordsData?.data?.records || []
  const meta = recordsData?.meta || null
  const activeRecord = detailData?.data?.record || null

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['billing-ledger-summary'] })
    queryClient.invalidateQueries({ queryKey: ['billing-ledger-records'] })
    queryClient.invalidateQueries({ queryKey: ['billing-ledger-record', selectedPurchaseId] })
    queryClient.invalidateQueries({ queryKey: ['purchase', selectedPurchaseId] })
  }

  const submitPayment = useMutation({
    mutationFn: () => {
      const fd = new FormData()
      fd.append('amount', payAmount)
      fd.append('paymentMethod', payMethod)
      if (payRef) fd.append('transactionReference', payRef)
      if (payNotes) fd.append('notes', payNotes)
      if (payFile) fd.append('file', payFile)
      return api.post(`/billing/records/${selectedPurchaseId}/payments`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    },
    onSuccess: () => {
      toast.success('Remaining payment submitted for verification')
      setPayOpen(false)
      setPayAmount('')
      setPayRef('')
      setPayNotes('')
      setPayFile(null)
      refreshAll()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const verifyPayment = useMutation({
    mutationFn: ({ paymentId, decision }) =>
      api.patch(`/billing/payments/${paymentId}/verify`, { decision, note: verifyNote }),
    onSuccess: (_, vars) => {
      toast.success(vars.decision === 'verified' ? 'Payment verified & receipt issued' : 'Payment rejected')
      setVerifyNote('')
      refreshAll()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const canVerify = role === 'admin' || role === 'dealer'
  const hasPendingRemaining = activeRecord?.payments?.some(
    (p) => p.paymentType === 'remaining' && p.verificationStatus === 'pending_verification'
  )

  return (
    <div className="space-y-6">
      {/* Real Calculated Billing Dashboard Summaries */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total invoiced" value={formatPKR(summary.totalInvoiced || 0, true)} icon={ReceiptText} tone="ink" />
        <StatCard label="Verified received" value={formatPKR(summary.totalVerifiedReceived || 0, true)} icon={CheckCircle2} tone="success" />
        <StatCard label="Outstanding balance" value={formatPKR(summary.totalOutstanding || 0, true)} icon={Clock} tone="warning" />
        <StatCard label="Pending verifications" value={summary.pendingVerifications || 0} icon={CircleDollarSign} tone="accent" />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Verified advance payments</p>
          <p className="mt-1 font-mono text-base font-bold text-ink">{formatPKR(summary.totalAdvancePayments || 0)}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Verified remaining payments</p>
          <p className="mt-1 font-mono text-base font-bold text-ink">{formatPKR(summary.totalRemainingPayments || 0)}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Completed financial transactions</p>
          <p className="mt-1 font-mono text-base font-bold text-success">{summary.completedTransactions || 0}</p>
        </div>
      </div>

      {/* Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            className="pl-9"
            placeholder="Search by Purchase Ref ID, buyer, or dealer…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
          />
        </div>
      </div>

      {/* Individual Billing Records Table */}
      {isLoading ? (
        <LoadingState label="Loading billing records…" />
      ) : isError ? (
        <ErrorState onRetry={refetch} />
      ) : records.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="No billing records yet"
          description="Individual buyer billing records appear here once a vehicle purchase is initiated."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-canvas/70 text-[10px] font-bold uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">Purchase Ref</th>
                  <th className="px-4 py-3">Buyer / Dealer</th>
                  <th className="px-4 py-3">Vehicle</th>
                  <th className="px-4 py-3 text-right">Total Payable</th>
                  <th className="px-4 py-3 text-right">Verified Paid</th>
                  <th className="px-4 py-3 text-right">Remaining</th>
                  <th className="px-4 py-3">Advance Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => {
                  const veh = [r.vehicle?.manufacturer?.name, r.vehicle?.model, r.vehicle?.variant].filter(Boolean).join(' ')
                  return (
                    <tr
                      key={r.purchaseId}
                      onClick={() => setSelectedPurchaseId(r.purchaseId)}
                      className="cursor-pointer border-b border-line/60 transition hover:bg-canvas/50"
                    >
                      <td className="px-4 py-3 font-mono font-bold text-ink">{r.purchaseReferenceId}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">{r.buyer?.name || '—'}</p>
                        <p className="text-[11px] text-muted">{r.dealer?.businessName || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-ink">{veh || 'Vehicle'}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-ink">{formatPKR(r.totalPayable)}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-success">{formatPKR(r.totalVerifiedPaid)}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-accent-dark">{formatPKR(r.remainingBalance)}</td>
                      <td className="px-4 py-3">
                        {r.advanceInvoice ? (
                          <Badge tone={r.advanceInvoice.paymentStatus === 'verified' ? 'success' : r.advanceInvoice.paymentStatus === 'rejected' ? 'danger' : 'warning'}>
                            {r.advanceInvoice.paymentStatus.replace(/_/g, ' ')}
                          </Badge>
                        ) : (
                          <span className="text-[11px] text-muted">Not issued</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <Button size="sm" variant="outline" onClick={() => setSelectedPurchaseId(r.purchaseId)}>
                          Manage
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {meta && <Pagination meta={meta} onPage={setPage} />}
        </div>
      )}

      {/* Individual Billing Record Detail Modal */}
      <Modal
        open={Boolean(selectedPurchaseId)}
        onOpenChange={(v) => { if (!v) setSelectedPurchaseId(null) }}
        title="Billing & Financial Ledger"
        description={activeRecord ? `${activeRecord.purchaseReferenceId} · ${activeRecord.buyer?.name}` : ''}
        size="xl"
        dismissible
      >
        {detailLoading || !activeRecord ? (
          <LoadingState label="Loading financial record…" />
        ) : (
          <div className="space-y-5 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Buyer</p>
                <p className="mt-1 font-bold text-ink">{activeRecord.buyer?.name}</p>
                <p className="text-muted">{activeRecord.buyer?.email}</p>
              </div>
              <div className="rounded-xl border border-line p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Dealer</p>
                <p className="mt-1 font-bold text-ink">{activeRecord.dealer?.businessName}</p>
                <p className="text-muted">{activeRecord.dealer?.phone}</p>
              </div>
              <div className="rounded-xl border border-line p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Vehicle</p>
                <p className="mt-1 font-bold text-ink">
                  {[activeRecord.vehicle?.manufacturer?.name, activeRecord.vehicle?.model, activeRecord.vehicle?.variant].filter(Boolean).join(' ')}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-canvas/50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Agreed Payable</p>
                <p className="mt-1 font-mono text-sm font-bold text-ink">{formatPKR(activeRecord.totalPayable)}</p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Verified Advance</p>
                <p className="mt-1 font-mono text-sm font-bold text-success">{formatPKR(activeRecord.verifiedAdvance)}</p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Verified Remaining</p>
                <p className="mt-1 font-mono text-sm font-bold text-success">{formatPKR(activeRecord.verifiedRemaining)}</p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Outstanding Balance</p>
                <p className="mt-1 font-mono text-sm font-bold text-accent-dark">{formatPKR(activeRecord.remainingBalance)}</p>
              </div>
            </div>

            {/* Documents & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas/40 p-3">
              <div className="flex flex-wrap gap-2">
                {activeRecord.advanceInvoice && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => downloadBlob(`/purchases/${activeRecord.purchaseId}/advance-invoice/pdf`, `${activeRecord.advanceInvoice.invoiceNumber}.pdf`)}
                  >
                    <Download className="h-3.5 w-3.5" /> Advance Invoice
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => downloadBlob(`/billing/records/${activeRecord.purchaseId}/statement/pdf`, `STATEMENT-${activeRecord.purchaseReferenceId}.pdf`)}
                >
                  <FileText className="h-3.5 w-3.5" /> Final Financial Statement
                </Button>
              </div>

              {activeRecord.remainingBalance > 0 && activeRecord.status !== 'cancelled' && !hasPendingRemaining && (
                <Button
                  size="sm"
                  variant="accent"
                  onClick={() => {
                    setPayAmount(String(activeRecord.remainingBalance))
                    setPayOpen(true)
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Record Remaining Payment
                </Button>
              )}
            </div>

            {/* Auditable Payment History */}
            <div>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted">Payment History &amp; Receipts</p>
              {!activeRecord.payments?.length ? (
                <p className="rounded-xl border border-dashed border-line p-4 text-center text-muted">No payment records recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {activeRecord.payments.map((p) => (
                    <div key={p._id} className="rounded-xl border border-line p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold uppercase text-ink">{p.paymentType} payment</span>
                            <Badge tone={VERIFY_TONE[p.verificationStatus] || 'neutral'}>
                              {p.verificationStatus.replace(/_/g, ' ')}
                            </Badge>
                            {p.receiptNumber && <span className="font-mono text-[11px] text-muted">{p.receiptNumber}</span>}
                          </div>
                          <p className="mt-1 text-[11px] text-muted">
                            {formatDateTime(p.paymentDate || p.createdAt)} · {p.paymentMethod?.replace(/_/g, ' ')}
                            {p.transactionReference ? ` · Ref: ${p.transactionReference}` : ''}
                          </p>
                          {p.verifiedAt && (
                            <p className="mt-0.5 text-[11px] text-success">
                              Verified on {formatDateTime(p.verifiedAt)}{p.verifiedBy?.name ? ` by ${p.verifiedBy.name}` : ''}
                            </p>
                          )}
                          {p.rejectionReason && (
                            <p className="mt-0.5 text-[11px] text-danger">Rejected: {p.rejectionReason}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-ink">{formatPKR(p.amount)}</span>
                          {p.evidence?.url && (
                            <a href={p.evidence.url} target="_blank" rel="noreferrer" className="rounded-lg border border-line p-1.5 text-muted hover:text-ink" title="View evidence">
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {p.verificationStatus === 'verified' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => downloadBlob(`/billing/payments/${p._id}/receipt/pdf`, `${p.receiptNumber || 'receipt'}.pdf`)}
                            >
                              <Download className="h-3.5 w-3.5" /> Receipt
                            </Button>
                          )}
                        </div>
                      </div>

                      {canVerify && p.verificationStatus === 'pending_verification' && (
                        <div className="mt-3 space-y-2 border-t border-line pt-3">
                          <Input
                            placeholder="Verification note or rejection reason (required if rejecting)"
                            value={verifyNote}
                            onChange={(e) => setVerifyNote(e.target.value)}
                          />
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={verifyNote.trim().length < 3}
                              loading={verifyPayment.isPending}
                              onClick={() => verifyPayment.mutate({ paymentId: p._id, decision: 'rejected' })}
                            >
                              <XCircle className="h-3.5 w-3.5" /> Reject
                            </Button>
                            <Button
                              size="sm"
                              variant="accent"
                              loading={verifyPayment.isPending}
                              onClick={() => verifyPayment.mutate({ paymentId: p._id, decision: 'verified' })}
                            >
                              <ShieldCheck className="h-3.5 w-3.5" /> Verify &amp; Issue Receipt
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Submit Remaining Payment Modal */}
      <Modal open={payOpen} onOpenChange={setPayOpen} title="Submit Remaining Payment" description="Uploading payment evidence enters Pending Verification status until verified." size="md" dismissible>
        <div className="space-y-3">
          <Input label="Amount (PKR)" type="number" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          <Select label="Payment Method" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="cheque">Pay Order / Cheque</option>
            <option value="cash">Cash at Dealership</option>
            <option value="online">Online Transfer</option>
            <option value="other">Other</option>
          </Select>
          <Input label="Transaction Reference" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="e.g. IBFT-992812" />
          <Textarea label="Notes (optional)" rows={2} value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Payment Evidence (optional)</label>
            <input type="file" accept="image/*,.pdf" onChange={(e) => setPayFile(e.target.files?.[0] || null)} className="block w-full text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" loading={submitPayment.isPending} onClick={() => submitPayment.mutate()}>
              Submit Payment
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
