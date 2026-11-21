import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { StatusBadge } from '../../components/ui/Badge'
import { Modal } from '../../components/ui/Modal'
import { Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { formatINR, formatDate } from '../../lib/utils'

const STATUSES = ['initiated', 'pending_dealer_confirmation', 'confirmed', 'evidence_submitted', 'under_verification', 'verified', 'cancelled']

export default function AdminPurchasesPage() {
  const queryClient = useQueryClient()
  const [verifying, setVerifying] = useState(null)
  const { register, handleSubmit, reset } = useForm({ defaultValues: { status: 'verified', note: '' } })
  const verify = useMutation({
    mutationFn: (values) => api.patch(`/purchases/${verifying._id}/verification`, values),
    onSuccess: () => { toast.success('Purchase updated. Invoice generated for verified sales.'); setVerifying(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update purchase'),
  })
  const columns = [
    { key: 'purchase', header: 'Purchase', render: (r) => <div><p className="text-xs font-bold text-ink">{r.group?.title || 'Purchase'}</p><p className="text-[11px] text-muted">{String(r._id).slice(-8).toUpperCase()}</p></div> },
    { key: 'buyer', header: 'Buyer / dealer', render: (r) => <div><p className="text-xs text-ink">{r.buyer?.name || '—'}</p><p className="text-[11px] text-muted">{r.dealer?.businessName}</p></div> },
    { key: 'amount', header: 'Amount', render: (r) => <span className="font-bold text-ink">{formatINR(r.totalAmount, true)}</span> },
    { key: 'evidence', header: 'Evidence', render: (r) => (r.evidence || []).length },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'date', header: 'Created', render: (r) => formatDate(r.createdAt) },
  ]
  return (
    <>
      <AdminList eyebrow="Finance" title="Purchase verification" description="Review proof of sale. Verified sales automatically generate dealer invoices."
        queryKey="admin-purchases" endpoint="/purchases/admin/list"
        filters={[{ key: 'status', label: 'All statuses', options: STATUSES }]}
        columns={columns} rowActions={(r) => !['verified', 'cancelled'].includes(r.status) ? (
          <button onClick={() => { setVerifying(r); reset({ status: 'verified', note: '' }) }} className="inline-flex items-center gap-1 rounded-lg bg-canvas px-2.5 py-1.5 text-[11px] font-semibold text-accent-dark"><BadgeCheck className="h-3.5 w-3.5" /> Verify</button>
        ) : null} />
      <Modal open={Boolean(verifying)} onOpenChange={(v) => !v && setVerifying(null)} title="Review purchase" description={`${(verifying?.evidence || []).length} evidence file(s) submitted`} size="sm"
        footer={<><Button variant="ghost" onClick={() => setVerifying(null)}>Cancel</Button><Button loading={verify.isPending} onClick={handleSubmit((v) => verify.mutate(v))}>Update status</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <div className="space-y-1.5">
            {(verifying?.evidence || []).map((e) => <a key={e._id} href={e.url} target="_blank" rel="noreferrer" className="block rounded-lg border border-line px-3 py-2 text-xs text-ink hover:bg-canvas">{e.originalName || 'Evidence'} · View ↗</a>)}
            {!verifying?.evidence?.length && <p className="text-xs text-muted">No evidence uploaded.</p>}
          </div>
          <Select label="Decision" {...register('status')}><option value="verified">Verify sale</option><option value="under_verification">Mark under verification</option></Select>
          <Textarea label="Note" rows={3} {...register('note')} placeholder="Enter a note" />
        </form>
      </Modal>
    </>
  )
}
