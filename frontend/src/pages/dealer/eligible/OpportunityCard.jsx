import { useState } from 'react'
import {
  Bookmark, CalendarClock, CarFront, CheckCircle2, Clock, Eye, MapPin, Package, Plus,
  UsersRound, Zap,
} from 'lucide-react'
import { Badge } from '../../../components/ui/Badge'
import Button from '../../../components/ui/Button'
import { Progress } from '../../../components/ui/Misc'
import { cn, formatINR, timeLeft, formatDate } from '../../../lib/utils'

export const STATUS_LABELS = {
  open: { label: 'Open for quotations', tone: 'success' },
  quoted: { label: 'Already quoted', tone: 'info' },
  closing_soon: { label: 'Closing soon', tone: 'warning' },
  closed: { label: 'Closed', tone: 'muted' },
  cancelled: { label: 'No longer eligible', tone: 'danger' },
}

function VehicleVisual({ vehicle }) {
  const [failed, setFailed] = useState(false)
  const image = vehicle?.images?.[0]?.url
  return (
    <div className="relative h-36 overflow-hidden rounded-xl bg-gradient-to-br from-ink via-ink-soft to-slate-700">
      {image && !failed ? (
        <img src={image} alt={`${vehicle?.manufacturer} ${vehicle?.model}`} className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <div className="flex h-full items-center justify-center">
          <CarFront className="h-16 w-16 text-white/15" strokeWidth={1} />
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-transparent to-transparent" />
      <div className="absolute bottom-2 left-3 flex items-center gap-2">
        <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white backdrop-blur">{vehicle?.year || 'Vehicle'}</span>
        {vehicle?.bodyType && <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur">{vehicle.bodyType}</span>}
      </div>
    </div>
  )
}

function Info({ icon: Icon, children, className }) {
  return <span className={cn('inline-flex items-center gap-1.5 text-[11px] text-muted', className)}><Icon className="h-3.5 w-3.5 shrink-0" />{children}</span>
}

export default function OpportunityCard({ item, onDetails, onSubmit, onToggleSave, saving, verified = true }) {
  const status = STATUS_LABELS[item.status] || STATUS_LABELS.open
  const v = item.vehicle || {}
  const canSubmit = item.isEligible && !item.alreadyOffered && verified
  const lockedLabel = item.lockedAt ? `Locked ${formatDate(item.lockedAt)}` : 'Awaiting lock'

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-soft transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="p-3 pb-0">
        <VehicleVisual vehicle={v} />
      </div>

      <div className="flex flex-1 flex-col p-4 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-accent-dark">{item.reference}</p>
            <h3 className="mt-0.5 truncate text-sm font-extrabold text-ink">{v.manufacturer || 'Vehicle'} {v.model}</h3>
            <p className="truncate text-xs text-muted">{v.variant || 'Standard variant'} · {v.year || '—'}</p>
          </div>
          <button
            type="button"
            onClick={() => onToggleSave?.(item)}
            disabled={saving}
            aria-label={item.saved ? 'Remove saved opportunity' : 'Save opportunity'}
            title={item.saved ? 'Remove from saved' : 'Save opportunity'}
            className={cn(
              'grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition',
              item.saved ? 'border-accent/40 bg-accent/15 text-accent-dark' : 'border-line text-muted hover:border-accent/40 hover:text-accent-dark'
            )}
          >
            <Bookmark className={cn('h-4 w-4', item.saved && 'fill-current')} />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge tone={status.tone}>{status.label}</Badge>
          {item.isNew && !item.alreadyOffered && <Badge tone="accent"><Zap className="h-3 w-3" /> New</Badge>}
          {item.closingSoon && !item.alreadyOffered && <Badge tone="warning"><CalendarClock className="h-3 w-3" /> Deadline near</Badge>}
          {item.participation && <Badge tone="info"><CheckCircle2 className="h-3 w-3" /> v{(item.participation.revisionCount || 0) + 1} submitted</Badge>}
        </div>

        <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-[11px] leading-relaxed text-muted">{item.title}</p>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
          <Info icon={UsersRound}><span className="font-semibold text-ink">{item.memberCount}/{item.targetSize}</span> members</Info>
          <Info icon={Package}><span className="font-semibold text-ink">{item.targetSize}</span> required</Info>
          <Info icon={MapPin}>{item.location}</Info>
          <Info icon={Clock}>{item.quoteDeadline ? timeLeft(item.quoteDeadline) : 'No deadline'}</Info>
        </div>

        <div className="mt-3">
          <Progress value={item.progressPercent} label="Group filled" tone={item.progressPercent >= 100 ? 'success' : 'accent'} />
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3 text-[11px]">
          <span className="font-bold text-ink">{formatINR(v.exShowroomPrice, true)}</span>
          <span className="text-muted">{lockedLabel}</span>
        </div>

        {v.specs?.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {v.specs.slice(0, 4).map((spec) => <span key={spec} className="rounded-md bg-canvas px-2 py-0.5 text-[10px] text-muted">{spec}</span>)}
          </div>
        )}

        <div className="mt-4 flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" onClick={() => onDetails?.(item)}><Eye className="h-4 w-4" /> Details</Button>
          {item.alreadyOffered ? (
            <Button variant="soft" size="sm" className="flex-1" onClick={() => onDetails?.(item)}>View status</Button>
          ) : (
            <Button variant="accent" size="sm" className="flex-1" disabled={!canSubmit} onClick={() => onSubmit?.(item)} title={!verified ? 'Complete verification to submit' : undefined}>
              <Plus className="h-4 w-4" /> Quote
            </Button>
          )}
        </div>
      </div>
    </article>
  )
}
