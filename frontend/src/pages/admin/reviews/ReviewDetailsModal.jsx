import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, FileText } from 'lucide-react'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import { Badge, StatusBadge } from '../../../components/ui/Badge'
import Button from '../../../components/ui/Button'
import { Skeleton } from '../../../components/ui/States'
import { formatDate, formatDateTime, titleCase } from '../../../lib/utils'

function Field({ label, children }) {
  return (
    <div className="rounded-xl border border-line bg-canvas/50 px-3.5 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1.5 break-words text-sm font-medium text-ink">{children ?? <span className="text-muted">—</span>}</div>
    </div>
  )
}

export default function ReviewDetailsModal({ open, onOpenChange, review }) {
  const id = review?._id
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-review', id],
    queryFn: () => api.get(`/reviews/admin/${id}`),
    enabled: open && Boolean(id),
  })

  const r = data?.data?.review || review
  const vehicle = r?.vehicle
  const targetLabel = r?.targetType === 'dealer'
    ? (r.dealer?.businessName || 'Dealer')
    : [vehicle?.model, vehicle?.variant].filter(Boolean).join(' · ') || 'Vehicle'

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Review details"
      size="md"
      dismissible={false}
      footer={<Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>}
    >
      {isLoading ? (
        <div className="space-y-3"><Skeleton className="h-6 w-1/2" /><Skeleton className="h-24 w-full" /><Skeleton className="h-32 w-full" /></div>
      ) : isError ? (
        <div className="rounded-xl border border-danger/20 bg-danger/5 px-4 py-6 text-center">
          <p className="text-sm font-semibold text-ink">Couldn't load review details.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()}>Try again</Button>
        </div>
      ) : r ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={r.status} />
                {r.verifiedPurchase && <Badge tone="success">Verified purchase</Badge>}
              </div>
              <h2 className="mt-2 break-words text-lg font-extrabold tracking-tight text-ink">{r.title || 'Buyer review'}</h2>
              <p className="mt-1 text-xs text-muted">Submitted {formatDateTime(r.createdAt)}</p>
            </div>
            <span className="shrink-0 text-sm text-accent">{'★'.repeat(r.rating || 0)}<span className="text-line">{'★'.repeat(5 - (r.rating || 0))}</span></span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Author">{r.reviewer?.name || 'Unknown reviewer'}{r.reviewer?.email ? <span className="mt-0.5 block text-[11px] font-normal text-muted">{r.reviewer.email}</span> : null}</Field>
            <Field label="Target">{titleCase(r.targetType)} · {targetLabel}</Field>
            <Field label="Rating">{r.rating} / 5</Field>
            <Field label="Purchase">{r.verifiedPurchase ? 'Verified purchase' : 'Unverified'}</Field>
            <Field label="Moderated by">{r.moderatedBy?.name || '—'}</Field>
            <Field label="Moderated at">{formatDate(r.moderatedAt)}</Field>
          </div>

          <div>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><FileText className="h-4 w-4 text-accent-dark" /> Review comment</h3>
            <p className="whitespace-pre-wrap rounded-xl border border-line bg-canvas/50 px-3.5 py-3 text-sm leading-relaxed text-ink-soft">{r.comment}</p>
          </div>

          {r.status === 'rejected' && r.rejectionReason && (
            <div className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/5 px-3.5 py-3 text-xs text-ink-soft">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
              <div><p className="font-semibold text-danger">Rejection reason</p><p className="mt-0.5 whitespace-pre-wrap">{r.rejectionReason}</p></div>
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  )
}
