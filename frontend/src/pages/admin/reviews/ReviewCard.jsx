import { Badge, StatusBadge } from '../../../components/ui/Badge'
import { Card, CardBody } from '../../../components/ui/Card'
import { formatDate } from '../../../lib/utils'
import ReviewActionsMenu from './ReviewActionsMenu'

/**
 * Admin review card — same card markup, spacing and typography as the
 * Dealer Panel's Reviews page, with the Groups-style actions menu added.
 */
export default function ReviewCard({ review, onView, onEdit, onAccept, onReject, onDelete }) {
  const r = review
  return (
    <Card>
      <CardBody>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2"><span className="inline-flex text-sm text-accent">{'★'.repeat(r.rating)}<span className="text-line">{'★'.repeat(5 - r.rating)}</span></span>{r.verifiedPurchase && <Badge tone="success">Verified purchase</Badge>}</div>
          <div className="flex shrink-0 items-center gap-1.5">
            <StatusBadge status={r.status} />
            <ReviewActionsMenu review={r} onView={onView} onEdit={onEdit} onAccept={onAccept} onReject={onReject} onDelete={onDelete} />
          </div>
        </div>
        <p className="mt-3 text-sm font-bold text-ink">{r.title || 'Buyer review'}</p>
        {r.targetType === 'vehicle' && r.vehicle && <p className="mt-1 text-[11px] font-semibold text-accent-dark">Vehicle: {r.vehicle.model}{r.vehicle.variant ? ` · ${r.vehicle.variant}` : ''}</p>}
        {r.targetType === 'dealer' && <p className="mt-1 text-[11px] font-semibold text-accent-dark">Dealer: {r.dealer?.businessName || 'Dealer'}</p>}
        <p className="mt-1 text-xs leading-relaxed text-muted">{r.comment}</p>
        <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
          <p className="text-[11px] text-muted">{r.reviewer?.name || 'Unknown reviewer'} · {formatDate(r.createdAt)}</p>
          {r.status === 'rejected' && r.rejectionReason && <p className="max-w-[50%] truncate text-[11px] text-danger" title={r.rejectionReason}>{r.rejectionReason}</p>}
        </div>
      </CardBody>
    </Card>
  )
}
