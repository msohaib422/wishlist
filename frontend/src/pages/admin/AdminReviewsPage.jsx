import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageSquare, Search } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader, Pagination } from '../../components/ui/Misc'
import { Select, Textarea } from '../../components/ui/Input'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import { Modal } from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { titleCase } from '../../lib/utils'
import ReviewCard from './reviews/ReviewCard'
import ReviewDetailsModal from './reviews/ReviewDetailsModal'
import ReviewEditModal from './reviews/ReviewEditModal'
import ReviewDeleteDialog from './reviews/ReviewDeleteDialog'

const PAGE_SIZE = 10

export default function AdminReviewsPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [viewing, setViewing] = useState(null)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [reviewing, setReviewing] = useState(null)
  const { register, handleSubmit, reset } = useForm()

  useEffect(() => { setPage(1) }, [search, status])

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-reviews', page, status, search],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) })
      if (status) qs.set('status', status)
      if (search) qs.set('search', search)
      return api.get(`/reviews/admin/pending?${qs}`)
    },
  })

  const reviews = data?.data || []
  const meta = data?.meta || null

  const moderate = useMutation({
    mutationFn: (values) => api.patch(`/reviews/admin/${reviewing._id}/moderate`, values),
    onSuccess: (_, values) => {
      // Reflect the new status in the cached cards immediately so the menu updates at once.
      queryClient.setQueriesData({ queryKey: ['admin-reviews'] }, (old) => old?.data ? {
        ...old,
        data: old.data.map((r) => r._id === reviewing._id
          ? { ...r, status: values.status, rejectionReason: values.status === 'rejected' ? (values.reason || '') : '' }
          : r),
      } : old)
      toast.success('Review moderated'); setReviewing(null); queryClient.invalidateQueries()
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not moderate'),
  })

  const openModerate = (review, nextStatus) => {
    setReviewing(review)
    reset({ status: nextStatus, reason: '' })
  }

  return (
    <div>
      <PageHeader eyebrow="Community" title="Review moderation" description="Approve or reject submitted reviews before they go public. Dealer ratings update automatically." />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search review text…" className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-xs outline-none focus:border-accent" />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </Select>
      </div>

      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : isLoading ? (
        <LoadingState />
      ) : reviews.length ? (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {reviews.map((r) => (
              <ReviewCard
                key={r._id}
                review={r}
                onView={setViewing}
                onEdit={setEditing}
                onAccept={(review) => openModerate(review, 'approved')}
                onReject={(review) => openModerate(review, 'rejected')}
                onDelete={setDeleting}
              />
            ))}
          </div>
          <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-surface">
            <Pagination meta={meta} onPage={setPage} />
          </div>
        </>
      ) : (
        <EmptyState icon={MessageSquare} title="No reviews found" description="Try adjusting your filters." />
      )}

      <ReviewDetailsModal open={Boolean(viewing)} onOpenChange={(v) => !v && setViewing(null)} review={viewing} />

      <ReviewEditModal open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} review={editing} />

      <ReviewDeleteDialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)} review={deleting} />

      <Modal open={Boolean(reviewing)} onOpenChange={(v) => !v && setReviewing(null)} title="Moderate review" size="sm"
        footer={<><Button variant="ghost" onClick={() => setReviewing(null)}>Cancel</Button><Button loading={moderate.isPending} onClick={handleSubmit((v) => moderate.mutate(v))}>Apply</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <div className="rounded-xl bg-canvas p-3 text-xs text-muted">
            <p className="font-semibold text-ink">{reviewing?.reviewer?.name || 'Unknown reviewer'} · {titleCase(reviewing?.targetType)}</p>
            <p className="mt-2">{reviewing?.comment}</p>
          </div>
          <select className="h-11 rounded-xl border border-line bg-surface px-3 text-sm" {...register('status')}><option value="approved">Approve</option><option value="rejected">Reject</option></select>
          <Textarea label="Reason (optional)" rows={3} {...register('reason')} placeholder="Enter reason (optional)" />
        </form>
      </Modal>
    </div>
  )
}
