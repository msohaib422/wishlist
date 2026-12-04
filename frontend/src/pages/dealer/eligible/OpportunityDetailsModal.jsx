import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import {
  BadgeCheck, Bookmark, CalendarClock, CarFront, CircleAlert, Clock, FileText,
  MapPin, Package, ShieldCheck, Truck, UsersRound,
} from 'lucide-react'
import api from '../../../lib/api'
import Button from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Badge, StatusBadge } from '../../../components/ui/Badge'
import { Progress } from '../../../components/ui/Misc'
import { ErrorState, LoadingState } from '../../../components/ui/States'
import { formatINR, formatDate, formatDateTime, timeLeft, cn } from '../../../lib/utils'
import { STATUS_LABELS } from './OpportunityCard'

function Section({ icon: Icon, title, children, className }) {
  return (
    <section className={cn('rounded-2xl border border-line bg-surface p-4', className)}>
      <div className="mb-3 flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent/15 text-accent-dark"><Icon className="h-4 w-4" /></span>
        <h4 className="text-xs font-extrabold uppercase tracking-wide text-ink">{title}</h4>
      </div>
      {children}
    </section>
  )
}

function Field({ label, value, className }) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 break-words text-xs font-semibold text-ink">{value === 0 || value === '0' ? '0' : value || '—'}</p>
    </div>
  )
}

function Grid({ children }) {
  return <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">{children}</div>
}

export default function OpportunityDetailsModal({ opportunityId, onClose, onSubmit, onToggleSave, saving, verified = true }) {
  const navigate = useNavigate()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['offers', 'eligible', 'detail', opportunityId],
    queryFn: () => api.get(`/offers/eligible/${opportunityId}`),
    enabled: Boolean(opportunityId),
  })
  const item = data?.data?.opportunity
  const status = STATUS_LABELS[item?.status] || STATUS_LABELS.open
  const v = item?.vehicle || {}

  return (
    <Modal
      open={Boolean(opportunityId)}
      onOpenChange={(open) => !open && onClose?.()}
      title="Opportunity details"
      description={item ? `${item.reference} · ${v.manufacturer} ${v.model}` : 'Loading opportunity…'}
      size="xl"
      footer={item && (
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button variant="outline" onClick={() => onToggleSave?.(item)} loading={saving}>
            <Bookmark className={cn('h-4 w-4', item.saved && 'fill-current')} /> {item.saved ? 'Saved' : 'Save'}
          </Button>
          {item.participation ? (
            <Button variant="soft" onClick={() => { onClose?.(); navigate('/dealer/offers') }}>View my quotation</Button>
          ) : (
            <Button variant="accent" disabled={!item.isEligible || !verified} onClick={() => onSubmit?.(item)} title={!verified ? 'Complete verification to submit' : undefined}>
              Submit quotation
            </Button>
          )}
        </>
      )}
    >
      {isLoading ? <LoadingState label="Loading opportunity details…" /> : isError || !item ? (
        <ErrorState message="Could not load this opportunity." onRetry={refetch} />
      ) : (
        <div className="space-y-4">
          {!verified && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-muted">
              <CircleAlert className="h-4 w-4 text-warning" />
              You can review opportunities now. Verification is required before submitting a quotation.
              <Link to="/dealer/verification" className="font-bold text-accent-dark hover:underline">Complete verification →</Link>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-ink to-ink-soft p-4 text-white">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-accent">{item.reference}</p>
              <h3 className="mt-1 text-lg font-extrabold">{v.manufacturer} {v.model} {v.variant ? `· ${v.variant}` : ''}</h3>
              <p className="mt-0.5 text-xs text-white/70">{item.title}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={status.tone} className="bg-white/10 text-white">{status.label}</Badge>
              {item.isNew && <Badge tone="accent" className="bg-accent/25 text-white">New</Badge>}
            </div>
          </div>

          <Section icon={UsersRound} title="Group overview">
            <Grid>
              <Field label="Group reference" value={item.reference} />
              <Field label="Current status" value={<StatusBadge status={item.groupStatus} />} />
              <Field label="Created" value={formatDate(item.createdAt)} />
              <Field label="Locked" value={item.lockedAt ? formatDateTime(item.lockedAt) : 'Not locked'} />
              <Field label="Members / target" value={`${item.memberCount} / ${item.targetSize}`} />
              <Field label="Opportunities quoted" value={item.offerCount} />
            </Grid>
            <Progress className="mt-4" value={item.progressPercent} label={`${item.memberCount} of ${item.targetSize} required members`} tone={item.progressPercent >= 100 ? 'success' : 'accent'} />
          </Section>

          <Section icon={CarFront} title="Vehicle requirements">
            <Grid>
              <Field label="Brand" value={v.manufacturer} />
              <Field label="Model" value={v.model} />
              <Field label="Year" value={v.year} />
              <Field label="Variant" value={v.variant || 'Not specified'} />
              <Field label="Quantity required" value={`${item.targetSize} units`} />
              <Field label="Vehicle condition" value={v.condition?.label} />
              <Field label="Body type" value={v.bodyType} />
              <Field label="Fuel / transmission" value={[v.fuelType, v.transmission].filter(Boolean).join(' · ')} />
              <Field label="Seats" value={v.seats} />
              <Field label="Engine" value={v.engine} />
              <Field label="Mileage" value={v.mileage} />
              <Field label="Power" value={v.power} />
              <Field label="Ex-showroom price" value={formatINR(v.exShowroomPrice, true)} />
            </Grid>
            {v.features?.length > 0 && (
              <div className="mt-3 border-t border-line pt-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Required features</p>
                <div className="mt-2 flex flex-wrap gap-1.5">{v.features.map((f) => <span key={f} className="rounded-md bg-canvas px-2 py-1 text-[10px] text-ink-soft">{f}</span>)}</div>
              </div>
            )}
            {v.colors?.length > 0 && (
              <div className="mt-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Colors</p>
                <p className="mt-1 text-xs text-ink-soft">{v.colors.join(', ')}</p>
              </div>
            )}
          </Section>

          <div className="grid gap-4 md:grid-cols-2">
            <Section icon={Truck} title="Delivery requirements">
              <Grid>
                <Field label="Delivery location" value={item.delivery?.location} className="col-span-2" />
                <Field label="Expected purchase timeframe" value={item.delivery?.expectedPurchaseTimeframe} className="col-span-2" />
              </Grid>
              {item.delivery?.additionalRequirements && (
                <p className="mt-3 rounded-xl bg-canvas/70 p-3 text-xs leading-relaxed text-ink-soft">{item.delivery.additionalRequirements}</p>
              )}
            </Section>

            <Section icon={FileText} title="Buyer requirements">
              <p className="text-xs leading-relaxed text-ink-soft">{item.buyerRequirements?.description || 'No description provided by the group.'}</p>
              {item.buyerRequirements?.additionalRequirements && (
                <p className="mt-3 rounded-xl bg-canvas/70 p-3 text-xs leading-relaxed text-ink-soft">{item.buyerRequirements.additionalRequirements}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted">
                <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{item.location}</span>
                <span className="inline-flex items-center gap-1"><Package className="h-3.5 w-3.5" />{item.targetSize} units</span>
              </div>
            </Section>
          </div>

          <Section icon={ShieldCheck} title="Quotation information">
            <Grid>
              <Field label="Submission deadline" value={item.quoteDeadline ? formatDateTime(item.quoteDeadline) : 'Not configured'} />
              <Field label="Time remaining" value={item.quoteDeadline ? timeLeft(item.quoteDeadline) : '—'} />
              <Field label="Participation" value={item.participation ? `Submitted · ${item.participation.status}` : 'Not submitted'} />
              <Field label="Already quoted" value={item.alreadyOffered ? 'Yes' : 'No'} />
              <Field label="Currency" value="PKR (platform standard)" />
              <Field label="Can submit now" value={item.isEligible ? (item.alreadyOffered ? 'Already quoted' : 'Yes') : 'No — window closed'} />
            </Grid>
            {item.participation && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-info/20 bg-info/5 p-3">
                <span className="flex items-center gap-2 text-xs text-ink-soft"><BadgeCheck className="h-4 w-4 text-info" /> Your quotation v{(item.participation.revisionCount || 0) + 1} · {formatINR(item.participation.finalPrice, true)}</span>
                <Link to="/dealer/offers" className="text-xs font-bold text-accent-dark hover:underline">Manage in My Quotations →</Link>
              </div>
            )}
          </Section>

          <p className="flex items-center gap-1.5 text-[11px] text-muted">
            <Clock className="h-3.5 w-3.5" /> Individual buyer details are private and are never shown to dealers.
          </p>
        </div>
      )}
    </Modal>
  )
}
