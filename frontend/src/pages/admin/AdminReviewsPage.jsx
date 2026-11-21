import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, X } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { StatusBadge } from '../../components/ui/Badge'
import { Modal } from '../../components/ui/Modal'
import { Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { formatDate } from '../../lib/utils'

export default function AdminReviewsPage() {
  const queryClient = useQueryClient()
  const [reviewing, setReviewing] = useState(null)
  const { register, handleSubmit, reset } = useForm()
  const moderate = useMutation({
    mutationFn: (values) => api.patch(`/reviews/admin/${reviewing._id}/moderate`, values),
    onSuccess: () => { toast.success('Review moderated'); setReviewing(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not moderate'),
  })
  const columns = [
    { key: 'review', header: 'Review', render: (r) => <div><p className="text-xs font-bold text-ink">{r.title || `${r.targetType} review`}</p><p className="line-clamp-1 text-[11px] text-muted">{r.comment}</p></div> },
    { key: 'author', header: 'Author', render: (r) => r.reviewer?.name || '—' },
    { key: 'rating', header: 'Rating', render: (r) => <span className="text-accent">{'★'.repeat(r.rating)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'date', header: 'Submitted', render: (r) => formatDate(r.createdAt) },
  ]
  return (
    <>
      <AdminList eyebrow="Community" title="Review moderation" description="Approve or reject submitted reviews before they go public. Dealer ratings update automatically."
        queryKey="admin-reviews" endpoint="/reviews/admin/pending" columns={columns}
        rowActions={(r) => <div className="flex gap-1">
          <button onClick={() => { setReviewing(r); reset({ status: 'approved' }) }} className="rounded-lg p-2 text-success hover:bg-success/10"><Check className="h-4 w-4" /></button>
          <button onClick={() => { setReviewing(r); reset({ status: 'rejected' }) }} className="rounded-lg p-2 text-danger hover:bg-danger/10"><X className="h-4 w-4" /></button>
        </div>} />
      <Modal open={Boolean(reviewing)} onOpenChange={(v) => !v && setReviewing(null)} title="Moderate review" size="sm"
        footer={<><Button variant="ghost" onClick={() => setReviewing(null)}>Cancel</Button><Button loading={moderate.isPending} onClick={handleSubmit((v) => moderate.mutate(v))}>Apply</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <p className="rounded-xl bg-canvas p-3 text-xs text-muted">{reviewing?.comment}</p>
          <select className="h-11 rounded-xl border border-line bg-surface px-3 text-sm" {...register('status')}><option value="approved">Approve</option><option value="rejected">Reject</option></select>
          <Textarea label="Reason (optional)" rows={3} {...register('reason')} placeholder="Enter reason (optional)" />
        </form>
      </Modal>
    </>
  )
}
