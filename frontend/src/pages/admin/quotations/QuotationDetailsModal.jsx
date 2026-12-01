import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Car, Crown, ShieldCheck, ExternalLink, MapPin, Clock, FileText, ReceiptText, History, Activity, AlertTriangle, CheckCircle2, Building2, Users } from 'lucide-react'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import { Tabs, SectionTitle } from '../../../components/ui/Misc'
import { StatusBadge, Badge } from '../../../components/ui/Badge'
import { Select } from '../../../components/ui/Input'
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/States'
import { formatDate, formatDateTime, titleCase } from '../../../lib/utils'

const has = (v) => v !== undefined && v !== null && v !== ''
const money = (v, cur = 'INR') => has(v) ? `${cur || 'INR'} ${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : 'Not provided'
const show = (v) => has(v) ? String(v) : 'Not provided'

function Field({ label, value, children }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3.5 py-3">
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <div className="mt-1 text-sm font-medium text-ink break-words">{children ?? show(value)}</div>
    </div>
  )
}

function Section({ title, icon: Icon, children }) {
  return (
    <section className="rounded-2xl border border-line bg-canvas/30 p-4">
      <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink-soft">
        {Icon && <Icon className="h-4 w-4 text-muted" />}{title}
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </section>
  )
}

const COMMERCIAL_FIELDS = [
  ['finalPrice', 'Final quoted price', money],
  ['pricePerUnit', 'Price per vehicle', money],
  ['currency', 'Currency', show],
  ['priceType', 'Price type', (v) => has(v) ? titleCase(v) : 'Not provided'],
  ['listPrice', 'Original / list price', money],
  ['originalPrice', 'Original price', money],
  ['discount', 'Group discount', money],
  ['discountPercentage', 'Discount %', (v) => has(v) ? `${v}%` : 'Not provided'],
  ['bookingAmount', 'Booking amount', money],
  ['taxes', 'Taxes', money],
  ['registrationCharges', 'Registration charges', money],
  ['insuranceCharges', 'Insurance charges', money],
  ['deliveryCharges', 'Delivery charges', money],
  ['otherMandatoryCharges', 'Other mandatory charges', money],
  ['optionalCharges', 'Optional charges', money],
  ['totalPayable', 'Explicit total payable', money],
  ['onRoadPrice', 'On-road price', money],
]

function PricingBreakdown({ o }) {
  const t = o.totalPayableInfo || {}
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <SectionTitle title="Price breakdown" />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="1 · Base vehicle price" value={money(t.baseVehiclePrice ?? o.finalPrice)} />
        <Field label="2 · Discount" value={money(t.discount ?? o.discount ?? 0)} />
        <Field label="3 · Mandatory charges" value={money(t.mandatoryCharges ?? 0)} />
        <Field label="4 · Optional charges" value={money(t.optionalCharges ?? 0)} />
        <Field label="Total payable" value={money(t.totalPayable ?? o.totalPayable ?? o.finalPrice)} />
        <Field label="Total source" value={show(t.totalPayableSource)} />
      </div>
      <p className="mt-2 text-[11px] text-muted">{t.note || 'Totals shown are explicit or clearly identified calculations; mandatory charges are not silently ignored.'}</p>
      {has(o.priceInclusions) && <p className="mt-2 text-xs text-ink-soft"><span className="font-semibold">Inclusions:</span> {o.priceInclusions}</p>}
      {has(o.priceExclusions) && <p className="mt-1 text-xs text-ink-soft"><span className="font-semibold">Exclusions:</span> {o.priceExclusions}</p>}
    </div>
  )
}

const SNAPSHOT_FIELDS = [
  'finalPrice', 'pricePerUnit', 'discount', 'discountPercentage', 'onRoadPrice', 'bookingAmount', 'taxes', 'registrationCharges',
  'insuranceCharges', 'deliveryCharges', 'otherMandatoryCharges', 'optionalCharges', 'totalPayable', 'priceType', 'availability',
  'deliveryDays', 'estimatedDeliveryTimeframe', 'expiresAt', 'validityDays', 'warranty', 'manufacturerWarranty', 'dealerWarranty',
  'freeServices', 'servicePackage', 'termsAndConditions', 'paymentTerms', 'financingAvailability', 'message',
]

function revisionChanges(a, b) {
  const prev = a?.snapshot || {}
  const next = b?.snapshot || {}
  return SNAPSHOT_FIELDS.filter((f) => JSON.stringify(prev[f] ?? null) !== JSON.stringify(next[f] ?? null)).map((field) => ({ field, previous: prev[field] ?? null, updated: next[field] ?? null }))
}

function fmtVal(v) {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'number') return v.toLocaleString('en-IN')
  if (v instanceof Date) return formatDate(v)
  if (Array.isArray(v)) return v.join(', ')
  return String(v)
}

function RevisionView({ revisions, offerId }) {
  const [view, setView] = useState(null) // revisionNumber to inspect
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const selected = view ? revisions.find((r) => r.revisionNumber === Number(view)) : null
  const a = revisions.find((r) => r.revisionNumber === Number(from))
  const b = revisions.find((r) => r.revisionNumber === Number(to))
  const changes = a && b ? revisionChanges(a, b) : []

  if (!revisions.length) return <EmptyState title="No revisions recorded" description="Initial submission and every revision are preserved here." />

  return (
    <div className="space-y-4">
      <SectionTitle title="Revision history" action={<Badge tone="muted">Read-only · history is never modified</Badge>} />
      <div className="overflow-hidden rounded-xl border border-line">
        <table className="w-full table-fixed text-left text-xs">
          <thead><tr className="border-b border-line bg-canvas/70"><th className="w-[12%] px-3 py-2 font-bold text-muted">Version</th><th className="w-[14%] px-3 py-2 font-bold text-muted">Price</th><th className="w-[14%] px-3 py-2 font-bold text-muted">Discount</th><th className="w-[14%] px-3 py-2 font-bold text-muted">Delivery</th><th className="w-[16%] px-3 py-2 font-bold text-muted">Submitted</th><th className="px-3 py-2 font-bold text-muted">Notes</th><th className="w-[12%] px-3 py-2 font-bold text-muted">Inspect</th></tr></thead>
          <tbody className="divide-y divide-line">
            {revisions.map((r) => (
              <tr key={r._id || r.revisionNumber}>
                <td className="px-3 py-2 font-bold text-ink">v{r.revisionNumber}{r.isInitial ? ' · initial' : ''}</td>
                <td className="px-3 py-2 text-ink">{money(r.snapshot?.finalPrice)}</td>
                <td className="px-3 py-2 text-ink">{money(r.snapshot?.discount ?? 0)}</td>
                <td className="px-3 py-2 text-ink">{has(r.snapshot?.deliveryDays) ? `${r.snapshot.deliveryDays}d` : '—'}</td>
                <td className="px-3 py-2 text-muted">{formatDateTime(r.createdAt)}</td>
                <td className="truncate px-3 py-2 text-muted" title={r.changeReason}>{r.changeReason || (r.isInitial ? 'Initial quotation' : '—')}</td>
                <td className="px-3 py-2"><button type="button" onClick={() => setView(String(r.revisionNumber))} className="text-xs font-semibold text-accent-dark hover:underline">View</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="rounded-xl border border-line bg-canvas/40 p-3">
          <p className="mb-2 text-xs font-bold text-ink">Full snapshot · v{selected.revisionNumber}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {SNAPSHOT_FIELDS.filter((f) => has(selected.snapshot?.[f])).map((f) => <Field key={f} label={titleCase(f)} value={fmtVal(selected.snapshot[f])} />)}
          </div>
          <p className="mt-2 text-[11px] text-muted">Historical revision is read-only and cannot be modified.</p>
        </div>
      )}

      {/* comparison between two revisions */}
      <div className="rounded-xl border border-line bg-surface p-3">
        <p className="mb-2 text-xs font-bold text-ink">Compare two revisions</p>
        <div className="grid grid-cols-2 gap-2">
          <Select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From revision"><option value="">From…</option>{revisions.map((r) => <option key={r.revisionNumber} value={r.revisionNumber}>v{r.revisionNumber}</option>)}</Select>
          <Select value={to} onChange={(e) => setTo(e.target.value)} aria-label="To revision"><option value="">To…</option>{revisions.map((r) => <option key={r.revisionNumber} value={r.revisionNumber}>v{r.revisionNumber}</option>)}</Select>
        </div>
        {a && b && (
          <div className="mt-3 overflow-hidden rounded-lg border border-line">
            <table className="w-full text-left text-xs"><thead><tr className="border-b border-line bg-canvas/70"><th className="px-3 py-2">Field</th><th className="px-3 py-2">Previous</th><th className="px-3 py-2">Updated</th></tr></thead>
              <tbody className="divide-y divide-line">{changes.length ? changes.map((c) => <tr key={c.field}><td className="px-3 py-2 font-semibold text-ink">{titleCase(c.field)}</td><td className="px-3 py-2 text-muted">{fmtVal(c.previous)}</td><td className="px-3 py-2 text-ink">{fmtVal(c.updated)}</td></tr>) : <tr><td colSpan={3} className="px-3 py-2 text-muted">No differences in compared fields.</td></tr>}</tbody></table>
          </div>
        )}
      </div>
    </div>
  )
}

export default function QuotationDetailsModal({ open, onOpenChange, offerId, onFlag, onWithdraw, onResolveFlag, initialTab = 'overview' }) {
  const navigate = useNavigate()
  const [tab, setTab] = useState(initialTab)
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-quotation', offerId],
    queryFn: () => api.get(`/admin/offers/${offerId}`),
    enabled: Boolean(open && offerId),
  })
  useEffect(() => { if (open) setTab(initialTab) }, [open, offerId, initialTab])
  const { data: activityData } = useQuery({
    queryKey: ['admin-quotation-activity', offerId],
    queryFn: () => api.get(`/admin/offers/${offerId}/activity`),
    enabled: Boolean(open && offerId && tab === 'activity'),
  })

  const offer = data?.data?.offer
  const revisions = data?.data?.revisions || []
  const audit = data?.data?.audit || []
  const events = activityData?.data?.events || []
  const vehicle = offer?.group?.vehicle || {}
  const manufacturer = vehicle.manufacturer?.name || vehicle.manufacturer || 'Not provided'
  const group = offer?.group || {}
  const dealer = offer?.dealer || {}
  const membership = offer?.membership || {}
  const originalSubmittedAt = revisions[0]?.createdAt || offer?.createdAt

  const tabs = useMemo(() => [
    { value: 'overview', label: 'Overview' },
    { value: 'commercial', label: 'Commercial' },
    { value: 'delivery', label: 'Delivery & availability' },
    { value: 'terms', label: 'Terms' },
    { value: 'revisions', label: `Revisions${revisions.length ? ` (${revisions.length})` : ''}` },
    { value: 'activity', label: 'Activity' },
  ], [revisions.length])

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Quotation details" description={offer ? `${offer._id}` : ''} size="xl" dismissible>
      {isLoading ? <LoadingState label="Loading quotation…" /> : isError ? <ErrorState message="Could not load quotation." onRetry={refetch} /> : !offer ? <EmptyState title="Quotation not found" /> : (
        <div className="space-y-4">
          {/* header */}
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={offer.status} />
                {offer.adminFlag?.active && <Badge tone="warning"><AlertTriangle className="h-3 w-3" /> Flagged</Badge>}
                <Badge tone="muted">v{offer.currentRevision || (offer.revisionCount || 0) + 1}</Badge>
                {(data?.data?.selectedByGroup || String(group.selectedOffer) === String(offer._id)) && <Badge tone="success">Selected</Badge>}
              </div>
              <h3 className="mt-2 break-words text-lg font-extrabold text-ink">{group.title || 'Group'}</h3>
              <p className="mt-0.5 text-xs text-muted">Quotation {offer._id} · Group {group._id}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Offered price</p>
              <p className="text-2xl font-extrabold text-ink">{money(offer.finalPrice)}</p>
              <p className="text-[11px] text-muted">per vehicle · {offer.currency || 'INR'}</p>
            </div>
          </div>

          {/* flag banner */}
          {offer.adminFlag?.active && (
            <div className="rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-xs text-ink-soft">
              <p className="font-bold text-ink">Flagged for review · {offer.adminFlag.category}</p>
              <p className="mt-1">{offer.adminFlag.reason}</p>
              <p className="mt-1 text-muted">Flagged {formatDateTime(offer.adminFlag.flaggedAt)} · flag does not change quotation status.</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => onResolveFlag?.(offer)} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Resolve flag
                </button>
                {has(offer.adminFlag.resolutionNotes) && <span className="text-[11px] text-muted">Previous resolution: {offer.adminFlag.resolutionNotes}</span>}
              </div>
            </div>
          )}

          <Tabs tabs={tabs} value={tab} onChange={setTab} />

          {tab === 'overview' && (
            <div className="space-y-4">
              <Section title="Quotation overview" icon={FileText}>
                <Field label="Quotation ID" value={offer._id} />
                <Field label="Group name" value={show(group.title)} />
                <Field label="Group ID" value={show(group._id)} />
                <Field label="Quotation status"><StatusBadge status={offer.status} /></Field>
                <Field label="Current revision" value={`v${offer.currentRevision || (offer.revisionCount || 0) + 1}`} />
                <Field label="Original submission date" value={formatDate(originalSubmittedAt)} />
                <Field label="Last updated" value={formatDateTime(offer.updatedAt)} />
                <Field label="Offer expiration" value={formatDateTime(offer.expiresAt)} />
                <Field label="Dealer submission timestamp" value={formatDateTime(originalSubmittedAt)} />
              </Section>

              <Section title="Vehicle information" icon={Car}>
                <Field label="Manufacturer" value={show(manufacturer)} />
                <Field label="Model" value={show(vehicle.model)} />
                <Field label="Variant" value={show(vehicle.variant)} />
                <Field label="Model year" value={show(vehicle.year)} />
                <Field label="Fuel type" value={show(vehicle.fuelType)} />
                <Field label="Transmission" value={show(vehicle.transmission)} />
                <Field label="Engine / motor" value={show(vehicle.engine || vehicle.power || vehicle.mileage)} />
                <Field label="Body type" value={show(vehicle.bodyType)} />
                <Field label="Seats" value={show(vehicle.seats)} />
                <Field label="Relevant specifications" value={Array.isArray(vehicle.features) && vehicle.features.length ? vehicle.features.join(', ') : 'Not provided'} />
                {vehicle.images?.[0]?.url && <div className="col-span-full"><img src={vehicle.images[0].url} alt="" className="h-32 w-full max-w-xs rounded-xl object-cover" /></div>}
              </Section>

              <Section title="Dealer information" icon={Building2}>
                <Field label="Dealer business name" value={show(dealer.businessName)} />
                <Field label="Dealer representative" value={show(dealer.user?.name)} />
                <Field label="Verification status"><Badge tone={dealer.verificationStatus === 'verified' ? 'success' : dealer.verificationStatus === 'rejected' || dealer.verificationStatus === 'suspended' ? 'danger' : 'warning'}>{titleCase(dealer.verificationStatus || 'unknown')}</Badge></Field>
                <Field label="Business location" value={dealer.address ? `${dealer.address.line1 || ''} ${dealer.address.city || ''} ${dealer.address.state || ''}`.trim() || 'Not provided' : 'Not provided'} />
                <Field label="Contact (admin)" value={[dealer.phone, dealer.user?.email, dealer.user?.phone].filter(Boolean).join(' · ') || 'Not provided'} />
                <Field label="Registration details" value={[dealer.businessType, dealer.gstin].filter(Boolean).join(' · ') || 'Not provided'} />
                <Field label="Dealer performance" value={`Rating ${dealer.rating?.average ?? '—'} (${dealer.rating?.count ?? 0}) · ${dealer.totalVerifiedSales ?? 0} verified sales`} />
                <div className="col-span-full flex flex-wrap gap-2">
                  <button type="button" onClick={() => { onOpenChange(false); navigate('/admin/dealers') }} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink hover:bg-canvas"><ExternalLink className="h-3.5 w-3.5" /> Dealer profile</button>
                  <button type="button" onClick={() => { onOpenChange(false); navigate(`/groups/${group._id}`) }} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink hover:bg-canvas"><ExternalLink className="h-3.5 w-3.5" /> Group details</button>
                </div>
              </Section>

              <Section title="Group information" icon={Users}>
                <Field label="Group name" value={show(group.title)} />
                <Field label="Group creator" value={show(group.createdBy?.name)} />
                <Field label="Creator email" value={show(group.createdBy?.email)} />
                <Field label="Current membership" value={membership.current ?? offer.activeMemberCount ?? '—'} />
                <Field label="Minimum members" value={membership.minimum ?? group.minMembers ?? '—'} />
                <Field label="Target members" value={membership.target ?? group.targetSize ?? '—'} />
                <Field label="Maximum members" value={membership.unlimited ? 'Unlimited' : (membership.maximum ?? group.maxCapacity ?? '—')} />
                <Field label="Group location"><span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{[group.city, group.state].filter(Boolean).join(', ') || 'Not provided'}</span></Field>
                <Field label="Group status"><StatusBadge status={group.status} /></Field>
                <Field label="Creation date" value={formatDate(group.createdAt)} />
                <Field label="Relevant deadline" value={formatDateTime(group.quoteDeadline || group.voteDeadline || group.purchaseDeadline || group.joinDeadline)} />
              </Section>

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => onFlag?.(offer)} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink hover:bg-canvas">Flag for review</button>
                <button type="button" onClick={() => onWithdraw?.(offer)} disabled={!['active', 'expired'].includes(offer.status)} className="rounded-lg border border-danger/30 px-3 py-2 text-xs font-semibold text-danger hover:bg-danger/5 disabled:opacity-40">Withdraw / disable</button>
              </div>
            </div>
          )}

          {tab === 'commercial' && (
            <div className="space-y-4">
              <PricingBreakdown o={offer} />
              <Section title="Commercial quotation details" icon={ReceiptText}>
                {COMMERCIAL_FIELDS.filter(([k]) => k !== 'finalPrice').map(([k, label, fmt]) => <Field key={k} label={label} value={fmt(offer[k], offer.currency)} />)}
                <Field label="Currency" value={offer.currency || 'INR'} />
              </Section>
            </div>
          )}

          {tab === 'delivery' && (
            <Section title="Vehicle availability & delivery" icon={Clock}>
              <Field label="Availability"><Badge tone={offer.availability === 'unavailable' ? 'danger' : 'info'}>{titleCase(offer.availability || 'unspecified')}</Badge></Field>
              <Field label="Estimated delivery timeframe" value={show(offer.estimatedDeliveryTimeframe || (has(offer.deliveryDays) ? `${offer.deliveryDays} days` : ''))} />
              <Field label="Delivery (days)" value={has(offer.deliveryDays) ? `${offer.deliveryDays} days` : 'Not provided'} />
              <Field label="Expected delivery date" value={has(offer.expectedDeliveryDate) ? formatDate(offer.expectedDeliveryDate) : 'Not provided (estimate only)'} />
              <Field label="Delivery location" value={show(offer.deliveryLocation)} />
              <Field label="Delivery method" value={show(offer.deliveryMethod)} />
              <Field label="Delivery charges" value={money(offer.deliveryCharges)} />
              <Field label="Availability confirmation date" value={has(offer.availabilityConfirmationDate) ? formatDate(offer.availabilityConfirmationDate) : 'Not provided'} />
              <Field label="Delivery conditions" value={show(offer.deliveryConditions)} />
              <Field label="Note" value="Estimated timeframe is not a guaranteed delivery date; only explicit commitments are shown." />
            </Section>
          )}

          {tab === 'terms' && (
            <div className="space-y-4">
              <Section title="Payment terms" icon={ReceiptText}>
                <Field label="Booking amount" value={money(offer.bookingAmount)} />
                <Field label="Payment milestones" value={show(offer.paymentMilestones)} />
                <Field label="Accepted payment methods" value={offer.acceptedPaymentMethods?.length ? offer.acceptedPaymentMethods.join(', ') : 'Not provided'} />
                <Field label="Remaining payment" value={show(offer.remainingPaymentRequirements)} />
                <Field label="Financing availability" value={show(offer.financingAvailability)} />
                <Field label="Financing conditions" value={show(offer.financingConditions)} />
                <Field label="Payment terms" value={show(offer.paymentTerms)} />
              </Section>
              <Section title="Warranty & after-sales">
                <Field label="Manufacturer warranty" value={show(offer.manufacturerWarranty || offer.warranty)} />
                <Field label="Dealer warranty" value={show(offer.dealerWarranty)} />
                <Field label="Warranty duration" value={show(offer.warrantyDuration)} />
                <Field label="Warranty exclusions" value={show(offer.warrantyExclusions)} />
                <Field label="Service package" value={show(offer.servicePackage)} />
                <Field label="Maintenance inclusions" value={show(offer.maintenanceInclusions)} />
                <Field label="Free services" value={show(offer.freeServices)} />
                <Field label="Roadside assistance" value={show(offer.roadsideAssistance)} />
                <Field label="Additional benefits" value={show(offer.additionalBenefits)} />
              </Section>
              <Section title="Offer conditions">
                <Field label="Quotation validity" value={formatDateTime(offer.expiresAt)} />
                <Field label="Validity days" value={has(offer.validityDays) ? `${offer.validityDays}` : 'Not provided'} />
                <Field label="Minimum group size" value={show(offer.minimumGroupSize)} />
                <Field label="Maximum group size" value={show(offer.maximumGroupSize)} />
                <Field label="Price-change conditions" value={show(offer.priceChangeConditions)} />
                <Field label="Cancellation conditions" value={show(offer.cancellationConditions)} />
                <Field label="Delivery conditions" value={show(offer.deliveryConditions)} />
                <Field label="Dealer-specific conditions" value={show(offer.dealerSpecificConditions)} />
                <Field label="Terms & conditions" value={show(offer.termsAndConditions)} />
                <Field label="Extras" value={offer.extras?.length ? offer.extras.join(', ') : 'Not provided'} />
                <Field label="Message" value={show(offer.message)} />
              </Section>
              <p className="text-[11px] text-muted">Only values submitted by the dealer are shown. Missing commercial information is marked “Not provided”; nothing is invented.</p>
            </div>
          )}

          {tab === 'revisions' && <RevisionView revisions={revisions} offerId={offer._id} />}

          {tab === 'activity' && (
            <div className="space-y-3">
              <SectionTitle title="Quotation activity timeline" />
              {events.length ? (
                <ol className="space-y-2">
                  {events.map((e, i) => (
                    <li key={`${e.kind}-${e.at}-${i}`} className="rounded-xl border border-line bg-surface px-3.5 py-3">
                      <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-ink">{e.title}</p><span className="text-[11px] text-muted">{formatDateTime(e.at)}</span></div>
                      <p className="mt-0.5 text-[11px] text-muted">{titleCase(e.kind)}{e.actor ? ` · ${e.actor}` : ''}{e.changeReason ? ` · ${e.changeReason}` : ''}{e.reason ? ` · ${e.reason}` : ''}</p>
                    </li>
                  ))}
                </ol>
              ) : <EmptyState title="No activity yet" />}
              {audit.length > 0 && (
                <div className="rounded-xl border border-line bg-canvas/40 p-3 text-[11px] text-muted">
                  <p className="mb-1 font-bold text-ink">Administrative audit ({audit.length})</p>
                  <ul className="space-y-1">{audit.map((a) => <li key={a._id}>{a.action} · {formatDateTime(a.createdAt)}{a.metadata?.reason ? ` · ${a.metadata.reason}` : ''}</li>)}</ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
