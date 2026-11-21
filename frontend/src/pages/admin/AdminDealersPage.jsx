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
import { formatDate } from '../../lib/utils'

export default function AdminDealersPage() {
  const queryClient = useQueryClient()
  const [reviewing, setReviewing] = useState(null)
  const { register, handleSubmit, reset } = useForm({ defaultValues: { decision: 'verified', reason: '' } })
  const open = (d) => { setReviewing(d); reset({ decision: 'verified', reason: '' }) }
  const decision = useMutation({
    mutationFn: (values) => api.patch(`/admin/dealers/${reviewing._id}/decision`, values),
    onSuccess: () => { toast.success('Verification updated'); setReviewing(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update'),
  })
  const columns = [
    { key: 'business', header: 'Dealership', render: (r) => <div><p className="text-xs font-bold text-ink">{r.businessName}</p><p className="text-[11px] text-muted">{r.user?.name} · {r.user?.email}</p></div> },
    { key: 'type', header: 'Type', render: (r) => r.businessType },
    { key: 'location', header: 'Location', render: (r) => `${r.address?.city || '—'}, ${r.address?.state || ''}` },
    { key: 'docs', header: 'Documents', render: (r) => (r.documents || []).length },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.verificationStatus} /> },
    { key: 'submitted', header: 'Submitted', render: (r) => formatDate(r.verificationSubmittedAt || r.createdAt) },
  ]
  return (
    <>
      <AdminList eyebrow="Trust" title="Dealer management" description="Review verification submissions and manage dealership status."
        queryKey="admin-dealers" endpoint="/admin/dealers"
        filters={[{ key: 'status', label: 'All statuses', options: ['unverified', 'pending', 'verified', 'rejected', 'suspended'] }]}
        columns={columns} rowActions={(r) => <button onClick={() => open(r)} className="inline-flex items-center gap-1 rounded-lg bg-canvas px-2.5 py-1.5 text-[11px] font-semibold text-accent-dark hover:bg-accent/10"><BadgeCheck className="h-3.5 w-3.5" /> Review</button>} />
      <Modal open={Boolean(reviewing)} onOpenChange={(v) => !v && setReviewing(null)} title={`Review ${reviewing?.businessName}`} description={`${(reviewing?.documents || []).length} documents submitted`} size="sm"
        footer={<><Button variant="ghost" onClick={() => setReviewing(null)}>Cancel</Button><Button loading={decision.isPending} onClick={handleSubmit((v) => decision.mutate(v))}>Apply decision</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <div className="space-y-1.5">
            {(reviewing?.documents || []).map((d) => (
              <a key={d._id} href={d.url} target="_blank" rel="noreferrer" className="block rounded-lg border border-line px-3 py-2 text-xs capitalize text-ink hover:bg-canvas">{d.type.replace(/_/g, ' ')} · View ↗</a>
            ))}
            {!reviewing?.documents?.length && <p className="text-xs text-muted">No documents uploaded.</p>}
          </div>
          <Select label="Decision" {...register('decision')}><option value="verified">Verify</option><option value="rejected">Reject</option><option value="suspended">Suspend</option><option value="pending">Pending</option><option value="unverified">Reset to unverified</option></Select>
          <Textarea label="Reason (shown to dealer)" rows={3} {...register('reason')} placeholder="Enter reason" />
        </form>
      </Modal>
    </>
  )
}
