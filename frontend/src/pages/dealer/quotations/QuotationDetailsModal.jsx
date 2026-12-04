import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  BadgeCheck, Ban, CalendarClock, CarFront, CircleDollarSign, ExternalLink, FileClock,
  FileText, History, Info, Pencil, Truck, UsersRound,
} from 'lucide-react'
import api from '../../../lib/api'
import Button from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Badge, StatusBadge } from '../../../components/ui/Badge'
import { Tabs } from '../../../components/ui/Misc'
import { ErrorState, LoadingState } from '../../../components/ui/States'
import { formatDate, formatDateTime } from '../../../lib/utils'
import {
  STATUS_INFO, Section, Field, FieldGrid, BreakdownRow, currentVersion,
  revisionRule, withdrawalRule, quotationMoneyExact, groupReference, vehicleBrand, safeDisplay,
} from './shared'

const AVAILABILITY_LABELS = {
  in_stock: 'In stock', limited_stock: 'Limited stock', factory_order: 'Factory order',
  booking_required: 'Booking required', awaiting_manufacturer_confirmation: 'Awaiting confirmation',
  unavailable: 'Unavailable', unspecified: 'Not specified',
}

function money(value, currency) {
  return value == null || value === '' ? '—' : quotationMoneyExact(value, currency)
}

export default function QuotationDetailsModal({ quotation, initialTab = 'overview', onClose, onRevise, onWithdraw }) {
  const [tab, setTab] = useState(initialTab)
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['offers', 'detail', quotation?._id],
    queryFn: () => api.get(`/offers/${quotation._id}`),
    enabled: Boolean(quotation?._id),
  })

  const payload = data?.data
  const offer = payload?.offer && typeof payload.offer === 'object' ? payload.offer : null
  const revisions = Array.isArray(payload?.revisions) ? payload.revisions : []
  const group = offer?.group && typeof offer.group === 'object' ? offer.group : {}
  const v = group.vehicle && typeof group.vehicle === 'object' ? group.vehicle : {}
  const brand = payload?.brand || vehicleBrand(v)
  const currency = offer?.currency || 'PKR'
  const status = STATUS_INFO[offer?.status]
  const current = currentVersion(offer)

  return (
    <Modal
      open={Boolean(quotation)}
      onOpenChange={(open) => !open && onClose?.()}
      title={`Quotation ${quotation?.reference || ''}`}
      description={group.title ? `${groupReference(group._id)} · ${group.title}` : undefined}
      size="xl"
      footer={offer && (
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          {withdrawalRule(offer).allowed && <Button variant="outline" onClick={() => onWithdraw?.(offer)}><Ban className="h-4 w-4" /> Withdraw</Button>}
          {revisionRule(offer).allowed && <Button variant="accent" onClick={() => onRevise?.(offer)}><Pencil className="h-4 w-4" /> Revise quotation</Button>}
        </>
      )}
    >
      {isLoading ? <LoadingState label="Loading quotation details…" /> : isError || !offer ? (
        <ErrorState message="Could not load this quotation." onRetry={refetch} />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-ink to-ink-soft p-4 text-white">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-accent">{groupReference(group._id)} · {quotation.reference}</p>
              <h3 className="mt-1 text-lg font-extrabold">{brand} {v.model} {v.variant ? `· ${v.variant}` : ''}</h3>
              <p className="mt-0.5 text-xs text-white/70">{group.title || 'Group no longer available'}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={status?.tone || 'muted'} className="bg-white/10 text-white">{status?.label || offer.status}</Badge>
              <Badge tone="info" className="bg-white/10 text-white">v{current}</Badge>
            </div>
          </div>

          {status?.description && (
            <div className="flex items-start gap-2 rounded-xl border border-info/20 bg-info/5 px-3 py-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
              <p className="text-[11px] leading-relaxed text-ink-soft">{status.description}</p>
            </div>
          )}

          <Tabs tabs={[{ value: 'overview', label: 'Overview' }, { value: 'history', label: 'Version history', count: revisions.length }]} value={tab} onChange={setTab} />

          {tab === 'overview' ? (
            <div className="space-y-4">
              <Section icon={UsersRound} title="Group information" action={
                group._id && <Link to={`/groups/${group._id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-bold text-accent-dark hover:underline">View group <ExternalLink className="h-3 w-3" /></Link>
              }>
                <FieldGrid>
                  <Field label="Group name" value={group.title} className="col-span-2" />
                  <Field label="Group reference" value={groupReference(group._id)} />
                  <Field label="Group status" value={<StatusBadge status={group.status} />} />
                  <Field label="Brand" value={brand} />
                  <Field label="Model" value={v.model} />
                  <Field label="Year" value={v.year} />
                  <Field label="Variant" value={v.variant || 'Not specified'} />
                  <Field label="Location" value={[group.city, group.state].filter(Boolean).join(', ')} />
                  <Field label="Target members" value={group.targetSize} />
                </FieldGrid>
              </Section>

              <Section icon={CircleDollarSign} title="Quotation information">
                <FieldGrid>
                  <Field label="Final quoted price" value={money(offer.finalPrice, currency)} />
                  <Field label="Currency" value={currency} />
                  <Field label="Price per unit" value={money(offer.pricePerUnit, currency)} />
                  <Field label="Price type" value={offer.priceType || 'Not specified'} />
                  <Field label="Vehicle availability" value={AVAILABILITY_LABELS[offer.availability] || 'Not specified'} />
                  <Field label="Delivery time" value={offer.deliveryDays != null ? `${offer.deliveryDays} days` : '—'} />
                  <Field label="Delivery charges" value={money(offer.deliveryCharges, currency)} />
                  <Field label="Delivery location" value={offer.deliveryLocation || 'Not specified'} />
                  <Field label="Warranty" value={offer.warranty} />
                  <Field label="Validity" value={offer.validityDays ? `${offer.validityDays} days` : '—'} />
                  <Field label="Valid until" value={formatDate(offer.expiresAt)} />
                </FieldGrid>
                {offer.message && <div className="mt-3 rounded-xl bg-canvas/70 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-muted">Dealer notes</p><p className="mt-1 text-xs leading-relaxed text-ink-soft">{offer.message}</p></div>}
                {Array.isArray(offer.extras) && offer.extras.length > 0 && <div className="mt-3"><p className="text-[10px] font-bold uppercase tracking-wide text-muted">Included extras</p><div className="mt-1.5 flex flex-wrap gap-1.5">{offer.extras.map((x) => <span key={x} className="rounded-md bg-canvas px-2 py-1 text-[10px] text-ink-soft">{safeDisplay(x)}</span>)}</div></div>}
                {offer.termsAndConditions && <div className="mt-3 rounded-xl bg-canvas/70 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-muted">Terms & conditions</p><p className="mt-1 text-xs leading-relaxed text-ink-soft">{offer.termsAndConditions}</p></div>}
                <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted"><FileText className="h-3.5 w-3.5" /> Supporting documents are not part of the existing quotation workflow.</p>
              </Section>

              <div className="grid gap-4 md:grid-cols-2">
                <Section icon={FileClock} title="Submission information">
                  <FieldGrid cols={2}>
                    <Field label="Submitted" value={formatDateTime(offer.createdAt)} />
                    <Field label="Latest revision" value={formatDateTime(offer.lastRevisionAt || (revisions.at(-1)?.createdAt))} />
                    <Field label="Current version" value={`v${current}`} />
                    <Field label="Status" value={<StatusBadge status={offer.status} />} />
                    <Field label="Last updated" value={formatDateTime(offer.updatedAt)} />
                    <Field label="Withdrawn on" value={formatDateTime(offer.withdrawnAt)} />
                  </FieldGrid>
                  {offer.withdrawnReason && <p className="mt-3 rounded-xl bg-danger/5 p-3 text-xs text-ink-soft">{offer.withdrawnReason}</p>}
                </Section>

                <Section icon={CircleDollarSign} title="Financial breakdown">
                  <div>
                    <BreakdownRow label="Price per unit" value={money(offer.pricePerUnit, currency)} />
                    {offer.listPrice != null && <BreakdownRow label="List price" value={money(offer.listPrice, currency)} />}
                    {offer.discount > 0 && <BreakdownRow label="Discount" value={`− ${money(offer.discount, currency)}`} />}
                    {offer.taxes != null && <BreakdownRow label="Taxes" value={money(offer.taxes, currency)} />}
                    {offer.registrationCharges != null && <BreakdownRow label="Registration charges" value={money(offer.registrationCharges, currency)} />}
                    {offer.insuranceCharges != null && <BreakdownRow label="Insurance charges" value={money(offer.insuranceCharges, currency)} />}
                    {offer.deliveryCharges != null && <BreakdownRow label="Delivery charges" value={money(offer.deliveryCharges, currency)} />}
                    {offer.otherMandatoryCharges != null && <BreakdownRow label="Other mandatory charges" value={money(offer.otherMandatoryCharges, currency)} />}
                    {offer.optionalCharges != null && <BreakdownRow label="Optional charges" value={money(offer.optionalCharges, currency)} />}
                    {offer.onRoadPrice != null && <BreakdownRow label="On-road price" value={money(offer.onRoadPrice, currency)} />}
                    {offer.totalPayable != null && <BreakdownRow label="Stated total payable" value={money(offer.totalPayable, currency)} />}
                    <BreakdownRow label="Final quoted price (per unit)" value={money(offer.finalPrice, currency)} strong />
                  </div>
                  <p className="mt-3 text-[11px] text-muted">Only values supplied in the quotation are shown. No charges are invented or recalculated.</p>
                </Section>
              </div>
            </div>
          ) : (
            <Section icon={History} title="Version history" action={<span className="text-[11px] text-muted">{revisions.length} recorded {revisions.length === 1 ? 'version' : 'versions'}</span>}>
              {revisions.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-xs text-muted">No version history has been recorded for this quotation.</p>
              ) : (
                <ol className="relative space-y-3 border-l border-line pl-5">
                  {[...revisions].reverse().map((r) => {
                    const isCurrent = r.revisionNumber === current
                    const snapshot = r.snapshot || {}
                    return (
                      <li key={r._id} className="relative">
                        <span className={`absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-surface ${isCurrent ? 'bg-accent' : 'bg-line'}`} />
                        <div className={`rounded-xl border p-3 ${isCurrent ? 'border-accent/40 bg-accent/5' : 'border-line bg-surface'}`}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-extrabold text-ink">v{r.revisionNumber}</span>
                              {isCurrent && <Badge tone="accent"><BadgeCheck className="h-3 w-3" /> Current</Badge>}
                              {r.isInitial && <Badge tone="muted">Initial submission</Badge>}
                            </div>
                            <span className="text-[11px] text-muted">{formatDateTime(r.createdAt)}</span>
                          </div>
                          <div className="mt-2 grid gap-2 text-[11px] sm:grid-cols-3">
                            <span className="text-ink-soft">Price: <strong>{money(snapshot.finalPrice, currency)}</strong></span>
                            <span className="text-ink-soft">Delivery: <strong>{snapshot.deliveryDays != null ? `${snapshot.deliveryDays} days` : '—'}</strong></span>
                            <span className="text-ink-soft">Validity: <strong>{snapshot.validityDays ? `${snapshot.validityDays} days` : '—'}</strong></span>
                          </div>
                          {r.changeReason && <p className="mt-2 text-[11px] italic text-muted">“{r.changeReason}”</p>}
                          <p className="mt-1 flex items-center gap-1 text-[10px] text-muted"><CalendarClock className="h-3 w-3" /> Archived snapshot — cannot be modified</p>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              )}
            </Section>
          )}
        </div>
      )}
    </Modal>
  )
}
