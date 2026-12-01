import { useQuery } from '@tanstack/react-query'
import { Star, MessageSquare } from 'lucide-react'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { Card, CardBody } from '../../components/ui/Card'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import { formatDate } from '../../lib/utils'

export default function DealerReviewsPage() {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['dealer', 'reviews'], queryFn: () => api.get('/dealers/reviews/me') })
  const items = data?.data?.items || []
  return (
    <div>
      <PageHeader eyebrow="Reputation" title="Buyer reviews" description="Reviews are published after admin moderation. Respond by delivering a great experience." />
      {isError ? <ErrorState onRetry={refetch} /> : isLoading ? <LoadingState /> : items.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((r) => (
            <Card key={r._id}>
              <CardBody>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2"><span className="inline-flex text-sm text-accent">{'★'.repeat(r.rating)}<span className="text-line">{'★'.repeat(5 - r.rating)}</span></span>{r.verifiedPurchase && <Badge tone="success">Verified purchase</Badge>}</div>
                  <StatusBadge status={r.status} />
                </div>
                <p className="mt-3 text-sm font-bold text-ink">{r.title || 'Buyer review'}</p>
                {r.targetType === 'vehicle' && r.vehicle && <p className="mt-1 text-[11px] font-semibold text-accent-dark">Vehicle: {r.vehicle.model}{r.vehicle.variant ? ` · ${r.vehicle.variant}` : ''}</p>}
                <p className="mt-1 text-xs leading-relaxed text-muted">{r.comment}</p>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                  <p className="text-[11px] text-muted">{r.reviewer?.name} · {formatDate(r.createdAt)}</p>
                  {r.status === 'rejected' && r.rejectionReason && <p className="text-[11px] text-danger">{r.rejectionReason}</p>}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      ) : <EmptyState icon={MessageSquare} title="No reviews yet" description="Buyer reviews will appear here after a purchase." />}
    </div>
  )
}
