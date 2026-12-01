import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { toast } from 'sonner'
import {
  Search, Filter, X, GitCompareArrows, Eye, Building2, UsersRound, Flag, Ban, History, BarChart3, ReceiptText,
  MoreHorizontal, CheckCircle2, AlertTriangle, TrendingUp, Clock, Car,
} from 'lucide-react'
import api from '../../lib/api'
import { PageHeader, Pagination } from '../../components/ui/Misc'
import { Select, Input, Textarea } from '../../components/ui/Input'
import { StatusBadge, Badge } from '../../components/ui/Badge'
import { EmptyState, ErrorState, SkeletonTable } from '../../components/ui/States'
import { Modal } from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { formatINR, formatDate, formatDateTime, titleCase } from '../../lib/utils'
import QuotationDetailsModal from './quotations/QuotationDetailsModal'

const PAGE_SIZE = 10

const STATUS_OPTIONS = ['active', 'expired', 'withdrawn', 'selected', 'not_selected']
const VERIFICATION_OPTIONS = ['unverified', 'pending', 'verified', 'rejected', 'suspended']
const GROUP_STATUS_OPTIONS = ['forming', 'locked', 'voting', 'deal_selected', 'completed', 'expired', 'cancelled', 'no_deal']
const PRICE_TYPE_LABEL = { cash: 'Cash', financing: 'Financing', other: 'Other', unspecified: 'Not specified' }
const AVAILABILITY_LABEL = { in_stock: 'In stock', limited_stock: 'Limited stock', factory_order: 'Factory order', booking_required: 'Booking required', awaiting_manufacturer_confirmation: 'Awaiting confirmation', unavailable: 'Unavailable', unspecified: 'Not specified' }

const EMPTY_FILTERS = {
  status: '', dealerVerification: '', manufacturer: '', model: '', variant: '', priceMin: '', priceMax: '',
  submittedFrom: '', submittedTo: '', validityFrom: '', validityTo: '', deliveryMin: '', deliveryMax: '', deliveryTimeframe: '',
  groupStatus: '', location: '', activeBuyingGroups: '', flagged: '',
}

function Stat({ label, value, icon: Icon, active, onClick, tone = 'ink', hint }) {
  return (
    <button type="button" onClick={onClick} title={hint} className={`rounded-2xl border bg-surface p-4 text-left transition hover:border-ink/30 ${active ? 'border-ink ring-2 ring-ink/10' : 'border-line'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-muted">{label}</span>
        {Icon && <Icon className={`h-4 w-4 ${tone === 'danger' ? 'text-danger' : tone === 'success' ? 'text-emerald-600' : 'text-muted'}`} />}
      </div>
      <p className="mt-2 text-2xl font-extrabold text-ink">{value}</p>
      {hint && <p className="mt-1 text-[10px] font-normal leading-tight text-muted">{hint}</p>}
    </button>
  )
}

function RowActions({ row, onView, onFlag, onWithdraw, onViewRevisions, navigate }) {
  const canWithdraw = ['active', 'expired'].includes(row.status)
  const item = 'flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft outline-none data-[highlighted]:bg-canvas data-[highlighted]:text-ink'
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" aria-label={`Actions for quotation ${row._id}`} onClick={(e) => e.stopPropagation()} className="grid h-8 w-8 place-items-center rounded-lg border border-transparent text-muted transition hover:border-line hover:bg-canvas hover:text-ink">
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" side="bottom" sideOffset={6} collisionPadding={8} avoidCollisions className="z-[100] min-w-[200px] rounded-xl border border-line bg-surface p-1.5 shadow-xl" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu.Item className={item} onSelect={() => onView(row)}><Eye className="h-4 w-4" /> View quotation</DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => navigate('/admin/dealers')}><Building2 className="h-4 w-4" /> View dealer</DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => navigate(`/groups/${row.group?._id || row.group}`)}><UsersRound className="h-4 w-4" /> View group</DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => onViewRevisions(row)}><History className="h-4 w-4" /> Revision history</DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item className={item} onSelect={() => onFlag(row)}><Flag className="h-4 w-4" /> Flag for review</DropdownMenu.Item>
          <DropdownMenu.Item className={`${item} text-danger data-[highlighted]:bg-danger/10`} disabled={!canWithdraw} onSelect={() => onWithdraw(row)}><Ban className="h-4 w-4" /> Withdraw / disable</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

function FlagDialog({ open, onOpenChange, quotation, onDone }) {
  const [category, setCategory] = useState('')
  const [reason, setReason] = useState('')
  const m = useMutation({
    mutationFn: () => api.post(`/admin/offers/${quotation._id}/flag`, { category, reason }),
    onSuccess: () => { toast.success('Quotation flagged for review'); onDone?.(); onOpenChange(false); setCategory(''); setReason('') },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not flag quotation'),
  })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Flag quotation for review" description="Flagging does not change quotation status." size="sm"
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button disabled={category.trim().length < 1 || reason.trim().length < 3 || m.isPending} loading={m.isPending} onClick={() => m.mutate()}>Flag for review</Button></>}>
      <div className="space-y-3">
        <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink-soft">Flag category</span><input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Suspicious pricing, incomplete terms" className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-accent" /></label>
        <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink-soft">Explanation</span><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Why is this quotation suspicious or incomplete?" className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent" /></label>
        <p className="text-[11px] text-muted">Administrator identity and timestamp are recorded. Audit history is preserved. This does not alter active/expired/selected/withdrawn status.</p>
      </div>
    </Modal>
  )
}

function ResolveFlagDialog({ open, onOpenChange, quotation, onDone }) {
  const [resolutionNotes, setResolutionNotes] = useState('')
  const m = useMutation({
    mutationFn: () => api.post(`/admin/offers/${quotation._id}/flag/resolve`, { resolutionNotes }),
    onSuccess: () => { toast.success('Flag resolved'); onDone?.(); onOpenChange(false); setResolutionNotes('') },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not resolve flag'),
  })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Resolve flag" description="Resolution is recorded in the audit history. Quotation status is unchanged." size="sm"
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button disabled={resolutionNotes.trim().length < 1 || m.isPending} loading={m.isPending} onClick={() => m.mutate()}>Resolve flag</Button></>}>
      <div className="space-y-3">
        <p className="text-xs text-ink-soft">Flagged: <span className="font-semibold">{quotation.adminFlag?.category || '—'}</span>{quotation.adminFlag?.reason ? ` · ${quotation.adminFlag.reason}` : ''}</p>
        <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink-soft">Resolution notes (required)</span><textarea value={resolutionNotes} onChange={(e) => setResolutionNotes(e.target.value)} rows={3} placeholder="What did the review conclude?" className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent" /></label>
        <p className="text-[11px] text-muted">Administrator identity and timestamp are recorded. The flag is cleared from active review but the quotation and its history remain.</p>
      </div>
    </Modal>
  )
}

function WithdrawDialog({ open, onOpenChange, quotation, onDone }) {
  const [reason, setReason] = useState('')
  const [confirm, setConfirm] = useState(false)
  const m = useMutation({
    mutationFn: () => api.post(`/admin/offers/${quotation._id}/withdraw`, { reason, confirm: true }),
    onSuccess: () => { toast.success('Quotation withdrawn'); onDone?.(); onOpenChange(false); setReason(''); setConfirm(false) },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not withdraw quotation'),
  })
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Withdraw / disable quotation" description="Administrative withdrawal is distinct from dealer withdrawal. History is preserved; nothing is hard-deleted." size="sm"
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="danger" disabled={!confirm || reason.trim().length < 3 || m.isPending} loading={m.isPending} onClick={() => m.mutate()}>Withdraw quotation</Button></>}>
      <div className="space-y-3">
        <div className="rounded-xl border border-danger/20 bg-danger/5 px-3 py-2 text-xs text-ink-soft">This removes the offer from active voting. It is not a dealer-initiated withdrawal and cannot be silently reactivated. No commercial records are deleted.</div>
        <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink-soft">Reason (required)</span><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent" placeholder="Why must this quotation be disabled?" /></label>
        <label className="flex items-start gap-2 text-xs text-ink-soft"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-line" /> I understand this administrative withdrawal is recorded and cannot bypass financial safeguards.</label>
      </div>
    </Modal>
  )
}

function ComparisonModal({ open, onOpenChange, groupId, selected, offers }) {
  const ids = selected.join(',')
  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-quotation-comparison', ids, groupId],
    queryFn: () => api.get(`/admin/offers/comparison?offerIds=${encodeURIComponent(ids)}${groupId ? `&groupId=${groupId}` : ''}`),
    enabled: open && selected.length >= 2,
  })
  const c = data?.data
  const fields = [
    'dealer', 'dealerVerification', 'finalPrice', 'discount', 'deliveryDays', 'onRoadPrice', 'totalPayable',
    'paymentTerms', 'bookingAmount', 'warranty', 'servicePackage', 'freeServices', 'roadsideAssistance',
    'expiresAt', 'priceType', 'availability', 'financingAvailability', 'cancellationConditions', 'termsAndConditions',
  ]
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Quotation comparison" description={`${selected.length} quotations · read-only`} size="xl" dismissible>
      {isLoading ? <SkeletonTable rows={4} /> : isError ? <ErrorState message="Could not compare quotations." /> : !c ? <EmptyState title="Select at least two quotations" /> : (
        <div className="space-y-3">
          {c.warnings?.length > 0 && <div className="rounded-xl border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-ink-soft"><p className="font-bold text-ink">Not directly comparable</p><ul className="mt-1 list-disc pl-4">{c.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
          <p className="text-[11px] text-muted">{c.note}</p>
          <div className="overflow-hidden rounded-xl border border-line">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead><tr className="border-b border-line bg-canvas/70"><th className="px-3 py-2 font-bold text-muted">Field</th>{c.offers.map((o) => <th key={o._id} className="px-3 py-2 font-bold text-ink">{o.dealer?.businessName || 'Dealer'}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {fields.map((f) => {
                    const vals = c.offers.map((o) => (f === 'dealer' ? o.dealer?.businessName : f === 'dealerVerification' ? o.dealer?.verificationStatus : o[f]))
                    const differ = new Set(vals.map((v) => JSON.stringify(v ?? null))).size > 1
                    return <tr key={f} className={differ ? 'bg-accent/5' : ''}><td className="px-3 py-2 font-semibold text-ink">{titleCase(f)}</td>{vals.map((v, i) => <td key={i} className="px-3 py-2 text-ink-soft">{v === null || v === undefined || v === '' ? '—' : typeof v === 'number' ? v.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v)}</td>)}</tr>
                  })}
                  <tr><td className="px-3 py-2 font-semibold text-ink">Mandatory charges</td>{c.offers.map((o, i) => <td key={i} className="px-3 py-2">{o.totalPayableInfo?.mandatoryCharges ?? 0}</td>)}</tr>
                  <tr><td className="px-3 py-2 font-semibold text-ink">Total payable</td>{c.offers.map((o, i) => <td key={i} className="px-3 py-2 font-bold text-ink">{o.totalPayableInfo?.totalPayable ?? '—'}</td>)}</tr>
                </tbody>
              </table>
            </div>
          </div>
          <p className="text-[11px] text-muted">Cheapest ≠ best. Delivery, mandatory charges, warranty, after-sales, validity and conditions must be considered.</p>
        </div>
      )}
    </Modal>
  )
}

export default function AdminOffersPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS })
  const [showFilters, setShowFilters] = useState(false)
  const [analyticsRange, setAnalyticsRange] = useState({ from: '', to: '' })

  const [viewingId, setViewingId] = useState(null)
  const [detailTab, setDetailTab] = useState('overview')
  const [flagging, setFlagging] = useState(null)
  const [resolving, setResolving] = useState(null)
  const [withdrawing, setWithdrawing] = useState(null)

  const [selected, setSelected] = useState([])
  const [comparing, setComparing] = useState(false)

  const activeFilterCount = useMemo(() => Object.entries(filters).filter(([, v]) => v !== '').length + (search ? 1 : 0), [filters, search])

  // reset pagination when filters/search change
  useEffect(() => { setPage(1) }, [search, filters])

  const query = useMemo(() => {
    const qs = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) })
    if (search.trim()) qs.set('search', search.trim())
    for (const [k, v] of Object.entries(filters)) { if (v !== '' && v != null) qs.set(k, String(v)) }
    return qs.toString()
  }, [page, search, filters])

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['admin-offers', query],
    queryFn: () => api.get(`/admin/offers?${query}`),
    placeholderData: (p) => p,
  })
  const { data: overviewData } = useQuery({ queryKey: ['admin-offers-overview'], queryFn: () => api.get('/admin/offers/overview') })
  const analyticsQuery = useMemo(() => {
    const qs = new URLSearchParams()
    if (analyticsRange.from) qs.set('from', analyticsRange.from)
    if (analyticsRange.to) qs.set('to', analyticsRange.to)
    return qs.toString()
  }, [analyticsRange])
  const { data: analyticsData } = useQuery({ queryKey: ['admin-offers-analytics', analyticsQuery], queryFn: () => api.get(`/admin/offers/analytics${analyticsQuery ? `?${analyticsQuery}` : ''}`) })

  const offers = data?.data || []
  const meta = data?.meta || null
  const overview = overviewData?.data?.overview || {}
  const analytics = analyticsData?.data?.analytics || {}

  const invalidate = () => { queryClient.invalidateQueries({ queryKey: ['admin-offers'] }); queryClient.invalidateQueries({ queryKey: ['admin-offers-overview'] }); queryClient.invalidateQueries({ queryKey: ['admin-offers-analytics'] }); queryClient.invalidateQueries({ queryKey: ['admin-quotation'] }) }

  const setFilter = (k, v) => setFilters((f) => ({ ...f, [k]: v }))
  const clearAll = () => { setFilters({ ...EMPTY_FILTERS }); setSearch(''); setPage(1); setSelected([]) }
  const setStatusFilter = (s) => { setFilters((f) => ({ ...f, status: f.status === s ? '' : s })); setPage(1) }

  const toggleSelect = (id, groupId) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id])
  const selectedOffers = offers.filter((o) => selected.includes(o._id))
  const comparisonGroupId = selectedOffers.length && selectedOffers.every((o) => String(o.group?._id || o.group) === String(selectedOffers[0].group?._id || selectedOffers[0].group)) ? String(selectedOffers[0].group?._id || selectedOffers[0].group) : null

  const openDetail = (o, tab = 'overview') => { setDetailTab(tab); setViewingId(o._id) }

  return (
    <div className="max-w-full">
      <PageHeader
        eyebrow="Oversight"
        title="Quotation monitoring"
        description="A complete automotive quotation oversight view: dealer offers, pricing breakdowns, delivery terms, immutable revision history, lifecycle status and administrative audit."
        actions={<Button variant="outline" size="sm" onClick={() => setShowFilters((v) => !v)}><Filter className="h-4 w-4" /> Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}</Button>}
      />

      {/* overview metrics */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        <Stat label="Total" value={overview.total ?? 0} icon={ReceiptText} active={!filters.status} onClick={() => setStatusFilter('')} />
        <Stat label="Active" value={overview.active ?? 0} icon={CheckCircle2} tone="success" active={filters.status === 'active'} onClick={() => setStatusFilter('active')} />
        <Stat label="Selected" value={overview.selected ?? 0} icon={CheckCircle2} tone="success" active={filters.status === 'selected'} onClick={() => setStatusFilter('selected')} />
        <Stat label="Expired" value={overview.expired ?? 0} icon={Clock} active={filters.status === 'expired'} onClick={() => setStatusFilter('expired')} />
        <Stat label="Withdrawn" value={overview.withdrawn ?? 0} icon={Ban} active={filters.status === 'withdrawn'} onClick={() => setStatusFilter('withdrawn')} />
        <Stat label="Not selected" value={overview.notSelected ?? overview.not_selected ?? 0} active={filters.status === 'not_selected'} onClick={() => setStatusFilter('not_selected')} />
        <Stat label="Flagged" value={overview.flagged ?? 0} icon={AlertTriangle} tone="danger" active={filters.flagged === 'true'} onClick={() => setFilter('flagged', filters.flagged === 'true' ? '' : 'true')} />
      </div>

      {/* search + filters */}
      <div className="mb-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="search Quotations" aria-label="Search quotations" className="h-11 w-full rounded-xl border border-line bg-surface pl-10 pr-10 text-sm text-ink outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/20" />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"><X className="h-4 w-4" /></button>}
          </div>
          <div className="w-full sm:w-52">
            <Select value={filters.status} onChange={(e) => setFilter('status', e.target.value)} aria-label="Quotation status" className="h-11 text-sm">
              <option value="">All statuses</option>
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </Select>
          </div>
          <div className="w-full sm:w-56">
            <Select value={filters.dealerVerification} onChange={(e) => setFilter('dealerVerification', e.target.value)} aria-label="Dealer verification" className="h-11 text-sm">
              <option value="">All dealers</option>
              {VERIFICATION_OPTIONS.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </Select>
          </div>
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input label="Manufacturer" value={filters.manufacturer} onChange={(e) => setFilter('manufacturer', e.target.value)} />
            <Input label="Model" value={filters.model} onChange={(e) => setFilter('model', e.target.value)} />
            <Input label="Variant" value={filters.variant} onChange={(e) => setFilter('variant', e.target.value)} />
            <Input label="Price min" type="number" value={filters.priceMin} onChange={(e) => setFilter('priceMin', e.target.value)} />
            <Input label="Price max" type="number" value={filters.priceMax} onChange={(e) => setFilter('priceMax', e.target.value)} />
            <Input label="Submitted from" type="date" value={filters.submittedFrom} onChange={(e) => setFilter('submittedFrom', e.target.value)} />
            <Input label="Submitted to" type="date" value={filters.submittedTo} onChange={(e) => setFilter('submittedTo', e.target.value)} />
            <Input label="Validity from" type="date" value={filters.validityFrom} onChange={(e) => setFilter('validityFrom', e.target.value)} />
            <Input label="Validity to" type="date" value={filters.validityTo} onChange={(e) => setFilter('validityTo', e.target.value)} />
            <Input label="Delivery min (days)" type="number" value={filters.deliveryMin} onChange={(e) => setFilter('deliveryMin', e.target.value)} />
            <Input label="Delivery max (days)" type="number" value={filters.deliveryMax} onChange={(e) => setFilter('deliveryMax', e.target.value)} />
            <Input label="Delivery timeframe" value={filters.deliveryTimeframe} onChange={(e) => setFilter('deliveryTimeframe', e.target.value)} />
            <div className="block"><span className="mb-1.5 block text-xs font-semibold text-ink-soft">Group status</span><Select value={filters.groupStatus} onChange={(e) => setFilter('groupStatus', e.target.value)}><option value="">Any group status</option>{GROUP_STATUS_OPTIONS.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select></div>
            <Input label="Group location" value={filters.location} onChange={(e) => setFilter('location', e.target.value)} />
            <div className="block"><span className="mb-1.5 block text-xs font-semibold text-ink-soft">Buying groups</span><Select value={filters.activeBuyingGroups} onChange={(e) => setFilter('activeBuyingGroups', e.target.value)}><option value="">All groups</option><option value="true">Active buying groups</option><option value="false">Closed buying groups</option></Select></div>
          </div>
        )}

        {(activeFilterCount > 0) && (
          <button type="button" onClick={clearAll} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink"><X className="h-3.5 w-3.5" /> Clear all filters</button>
        )}
      </div>

      {/* comparison bar */}
      {selected.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-4 py-3">
          <span className="text-xs font-semibold text-ink">{selected.length} selected for comparison</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setSelected([])} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink">Clear</button>
            <button type="button" disabled={selected.length < 2} onClick={() => setComparing(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"><GitCompareArrows className="h-3.5 w-3.5" /> Compare</button>
          </div>
        </div>
      )}

      {/* summary */}
      {meta && !isLoading && <p className="mb-3 text-xs text-muted"><span className="font-semibold text-ink">{meta.total}</span> quotation{meta.total === 1 ? '' : 's'}{isFetching ? ' · updating…' : ''}</p>}

      {/* table */}
      {isError ? <ErrorState message="Could not load quotations." onRetry={refetch} /> : isLoading ? <SkeletonTable rows={8} /> : offers.length === 0 ? (
        <EmptyState title={activeFilterCount ? 'No quotations match your filters' : 'No quotations yet'} description={activeFilterCount ? 'Try adjusting search or filters.' : 'Dealer quotations submitted to buying groups will appear here.'} action={activeFilterCount ? <Button variant="outline" size="sm" onClick={clearAll}>Clear all filters</Button> : null} />
      ) : (
        <div className="w-full max-w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-sm shadow-ink/5">
          <div className="hidden w-full max-w-full overflow-hidden lg:block">
            <table className="w-full max-w-full table-fixed border-collapse text-left text-sm" style={{ tableLayout: 'fixed', width: '100%' }}>
              <colgroup>
                <col className="w-[3%]" /><col className="w-[17%]" /><col className="w-[15%]" /><col className="w-[11%]" /><col className="w-[8%]" /><col className="w-[8%]" /><col className="w-[7%]" /><col className="w-[10%]" /><col className="w-[9%]" /><col className="w-[8%]" /><col className="w-[6%]" />
              </colgroup>
              <thead><tr className="border-b border-line bg-canvas/70">
                <th className="px-2 py-3"><span className="sr-only">Select</span></th>
                <th className="overflow-hidden px-3 py-3 text-[11px] font-bold uppercase tracking-wide text-muted">Group</th>
                <th className="overflow-hidden px-3 py-3 text-[11px] font-bold uppercase tracking-wide text-muted">Dealer</th>
                <th className="overflow-hidden px-3 py-3 text-[11px] font-bold uppercase tracking-wide text-muted">Offered price</th>
                <th className="overflow-hidden px-3 py-3 text-[11px] font-bold uppercase tracking-wide text-muted">Price type</th>
                <th className="overflow-hidden px-3 py-3 text-[11px] font-bold uppercase tracking-wide text-muted">Delivery</th>
                <th className="overflow-hidden px-3 py-3 text-[11px] font-bold uppercase tracking-wide text-muted">Version</th>
                <th className="overflow-hidden px-3 py-3 text-[11px] font-bold uppercase tracking-wide text-muted">Validity</th>
                <th className="overflow-hidden px-3 py-3 text-[11px] font-bold uppercase tracking-wide text-muted">Status</th>
                <th className="overflow-hidden px-3 py-3 text-[11px] font-bold uppercase tracking-wide text-muted">Submitted</th>
                <th className="overflow-hidden px-3 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-muted">Actions</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {offers.map((o) => {
                  const v = o.group?.vehicle || {}
                  const vehName = [v.manufacturer?.name, v.model, v.variant].filter(Boolean).join(' ')
                  return (
                    <tr key={o._id} className="cursor-pointer align-top transition hover:bg-canvas/50" onClick={() => openDetail(o)}>
                      <td className="overflow-hidden px-2 py-3.5" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={selected.includes(o._id)} onChange={() => toggleSelect(o._id)} aria-label={`Select quotation ${o._id} for comparison`} className="h-4 w-4 rounded border-line" /></td>
                      <td className="overflow-hidden px-3 py-3.5">
                        <p className="line-clamp-2 break-words text-sm font-bold text-ink" title={o.group?.title}>{o.group?.title || '—'}</p>
                        <p className="mt-1 flex items-center gap-1 truncate text-[11px] text-muted"><Car className="h-3 w-3 shrink-0" /><span className="truncate">{vehName || 'Vehicle'}</span></p>
                      </td>
                      <td className="overflow-hidden px-3 py-3.5">
                        <p className="truncate text-[13px] font-medium text-ink" title={o.dealer?.businessName}>{o.dealer?.businessName || 'Dealer'}</p>
                        <p className="mt-0.5"><Badge tone={o.dealer?.verificationStatus === 'verified' ? 'success' : o.dealer?.verificationStatus === 'rejected' || o.dealer?.verificationStatus === 'suspended' ? 'danger' : 'warning'}>{titleCase(o.dealer?.verificationStatus || 'unknown')}</Badge></p>
                      </td>
                      <td className="overflow-hidden px-3 py-3.5 font-bold text-ink">{formatINR(o.finalPrice, false)}<span className="block truncate text-[10px] font-normal text-muted">{o.currency || 'PKR'}</span></td>
                      <td className="overflow-hidden px-3 py-3.5 text-[12px] text-ink-soft">{PRICE_TYPE_LABEL[o.priceType] || 'Not specified'}</td>
                      <td className="overflow-hidden px-3 py-3.5 text-[12px] text-ink-soft">{o.deliveryDays != null ? `${o.deliveryDays}d` : '—'}<span className="block truncate text-[10px] text-muted">{AVAILABILITY_LABEL[o.availability] || ''}</span></td>
                      <td className="overflow-hidden px-3 py-3.5 text-[12px] font-semibold text-ink">v{o.currentRevision || (o.revisionCount || 0) + 1}</td>
                      <td className="overflow-hidden px-3 py-3.5 text-[12px] text-ink-soft"><span className="block truncate" title={formatDateTime(o.expiresAt)}>{formatDate(o.expiresAt)}</span></td>
                      <td className="overflow-hidden px-3 py-3.5"><StatusBadge status={o.status} />{o.adminFlag?.active && <span className="mt-1 block"><Badge tone="warning"><AlertTriangle className="h-3 w-3" /> Flagged</Badge></span>}</td>
                      <td className="overflow-hidden px-3 py-3.5 text-[12px] text-ink-soft"><span className="block truncate">{formatDate(o.createdAt)}</span></td>
                      <td className="overflow-hidden px-3 py-3.5 text-right" onClick={(e) => e.stopPropagation()}><RowActions row={o} onView={(x) => openDetail(x)} onFlag={(x) => setFlagging(x)} onWithdraw={(x) => setWithdrawing(x)} onViewRevisions={(x) => openDetail(x, 'revisions')} navigate={navigate} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* mobile / tablet cards */}
          <ul className="divide-y divide-line lg:hidden">
            {offers.map((o) => {
              const v = o.group?.vehicle || {}
              return (
                <li key={o._id} className="px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <button type="button" onClick={() => openDetail(o)} className="min-w-0 flex-1 text-left"><p className="break-words text-sm font-bold text-ink">{o.group?.title || '—'}</p><p className="truncate text-[11px] text-muted">{[v.manufacturer?.name, v.model, v.variant].filter(Boolean).join(' ')}</p></button>
                    <RowActions row={o} onView={(x) => openDetail(x)} onFlag={(x) => setFlagging(x)} onWithdraw={(x) => setWithdrawing(x)} onViewRevisions={(x) => openDetail(x, 'revisions')} navigate={navigate} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2"><StatusBadge status={o.status} /><Badge tone="muted">v{o.currentRevision || (o.revisionCount || 0) + 1}</Badge><span className="truncate text-[11px] text-muted">{o.dealer?.businessName}</span></div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="min-w-0 rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Offered price</p><p className="mt-0.5 truncate font-bold text-ink">{formatINR(o.finalPrice, false)}</p></div>
                    <div className="min-w-0 rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Delivery</p><p className="mt-0.5 truncate font-medium text-ink">{o.deliveryDays != null ? `${o.deliveryDays} days` : '—'}</p></div>
                    <div className="min-w-0 rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Validity</p><p className="mt-0.5 truncate font-medium text-ink">{formatDate(o.expiresAt)}</p></div>
                    <div className="min-w-0 rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Submitted</p><p className="mt-0.5 truncate font-medium text-ink">{formatDate(o.createdAt)}</p></div>
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="rounded-b-2xl border-t border-line"><Pagination meta={meta} onPage={setPage} /></div>
        </div>
      )}

      {/* analytics */}
      <section className="mt-8 rounded-2xl border border-line bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><BarChart3 className="h-5 w-5 text-muted" /><h2 className="text-base font-bold text-ink">Quotation analytics</h2></div>
          <div className="flex flex-wrap items-end gap-2">
            <Input label="From" type="date" value={analyticsRange.from} onChange={(e) => setAnalyticsRange((r) => ({ ...r, from: e.target.value }))} />
            <Input label="To" type="date" value={analyticsRange.to} onChange={(e) => setAnalyticsRange((r) => ({ ...r, to: e.target.value }))} />
            {(analyticsRange.from || analyticsRange.to) && <button type="button" onClick={() => setAnalyticsRange({ from: '', to: '' })} className="h-10 rounded-xl border border-line px-3 text-xs font-semibold text-muted hover:text-ink">Clear dates</button>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <Stat label="Submitted" value={analytics.totalQuotationsSubmitted ?? 0} />
          <Stat label="Revisions" value={analytics.totalRevisions ?? 0} />
          <Stat label="Avg. Quotations / Group" value={analytics.averageQuotationsPerGroup != null ? analytics.averageQuotationsPerGroup.toFixed(1) : '—'} hint="Average number of dealer quotations received per buying group." />
          <Stat label="Active dealers" value={analytics.activeDealerParticipation ?? 0} />
          <Stat label="Avg price" value={analytics.averageFinalPrice != null ? formatINR(Math.round(analytics.averageFinalPrice)) : '—'} />
          <Stat label="Avg discount" value={analytics.averageDiscount != null ? formatINR(Math.round(analytics.averageDiscount)) : '—'} />
          <Stat label="Avg delivery" value={analytics.averageDeliveryDays != null ? `${analytics.averageDeliveryDays.toFixed(1)}d` : '—'} />
          <Stat label="Selected rate" value={analytics.selectedQuotationRate != null ? `${Math.round(analytics.selectedQuotationRate * 100)}%` : '—'} icon={TrendingUp} />
        </div>
        <p className="mt-3 text-[11px] text-muted">{analytics.note || 'Counts use actual quotation records; revisions are not counted as independent quotations.'}</p>
      </section>

      {/* dialogs */}
      <QuotationDetailsModal open={Boolean(viewingId)} onOpenChange={(v) => !v && setViewingId(null)} offerId={viewingId} initialTab={detailTab} onFlag={(o) => setFlagging(o)} onResolveFlag={(o) => setResolving(o)} onWithdraw={(o) => setWithdrawing(o)} />
      <FlagDialog open={Boolean(flagging)} onOpenChange={(v) => !v && setFlagging(null)} quotation={flagging || {}} onDone={invalidate} />
      <ResolveFlagDialog open={Boolean(resolving)} onOpenChange={(v) => !v && setResolving(null)} quotation={resolving || {}} onDone={invalidate} />
      <WithdrawDialog open={Boolean(withdrawing)} onOpenChange={(v) => !v && setWithdrawing(null)} quotation={withdrawing || {}} onDone={invalidate} />
      <ComparisonModal open={comparing} onOpenChange={setComparing} groupId={comparisonGroupId} selected={selected} offers={selectedOffers} />
    </div>
  )
}
